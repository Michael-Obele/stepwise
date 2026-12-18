import * as v from 'valibot';

export type ReducedMotion = 'system' | 'reduce' | 'full';

export interface FinishedValue {
	finishedAt: string;
	skipped: number[];
	attested: number[];
	verified: number[];
}

export interface AnswerValue {
	picked?: number;
	fill?: Record<string, number>;
	editorText?: string;
	// Project-scale lessons (additive, schema stays 1): per-path learner text for
	// files-mode edit steps. Absent on pre-existing exports, which still parse.
	files?: Record<string, string>;
	// Persistence slice (additive, schema stays 1): learner-edited run-step
	// argv/stdin. Caps mirror the runner (profiles.ts): at most 8 strings of
	// at most 4096 chars each, stdin at most 10 KB. Absent on older exports.
	runArgv?: string[];
	runStdin?: string;
	// Capability slice 1 (additive, schema stays 1): parsons/order learner sequence (line/item ids),
	// match selections (pair id -> chosen right text), and whether Reveal was used on that step.
	// All optional, so pre-slice exports still parse unchanged.
	order?: string[];
	pairs?: Record<string, string>;
	spotLine?: number;
	recallChoice?: Record<string, number>;
	recallText?: Record<string, string>;
	revealed?: boolean;
	skipped?: boolean;
	checked?: boolean;
	attested?: boolean;
	verified?: boolean;
	attestedText?: string;
	verifiedText?: string;
	examFirstAttempt?: boolean;
	examDeadlineEpochMs?: number;
	updatedAt: string;
}

export interface FinishedRecord extends FinishedValue {
	id: string;
}

export interface AnswerRecord extends AnswerValue {
	id: string;
}

export interface SettingsRecord {
	id: string;
	reducedMotion?: ReducedMotion;
	// Generic settings payload (getSettingValue/putSettingValue in store.ts).
	// Never exported: serializeProgress reads only reducedMotion, so demo and
	// per-lesson position records stay out of progress exports.
	value?: unknown;
}

export interface ProgressExport {
	schema: 1;
	exportedAt: string;
	finished: Record<string, FinishedValue>;
	answers: Record<string, AnswerValue>;
	settings: { reducedMotion?: ReducedMotion };
}

export interface ProgressCounts {
	finished: number;
	answers: number;
}

const isoString = v.pipe(
	v.string(),
	v.check((s) => !Number.isNaN(Date.parse(s)), 'expected an ISO timestamp string'),
);

const stepIndex = v.pipe(v.number(), v.integer(), v.minValue(0));

const finishedValueSchema = v.object({
	finishedAt: isoString,
	skipped: v.pipe(v.array(stepIndex), v.maxLength(1000)),
	attested: v.pipe(v.array(stepIndex), v.maxLength(1000)),
	verified: v.pipe(v.array(stepIndex), v.maxLength(1000)),
});

// Mirrors validateProjectFiles in runner/profiles.ts without importing its
// node-only modules into browser progress code: at most 50 files, each at
// most 1 MB, no empty keys.
const projectFilesSchema = v.optional(
	v.pipe(
		v.record(v.string(), v.pipe(v.string(), v.maxLength(1024 * 1024))),
		v.check(
			(files) => Object.keys(files).length <= 50 && Object.keys(files).every((k) => k.length > 0),
			'at most 50 project files with non-empty paths',
		),
	),
);

// Mirrors the runner caps in runner/profiles.ts (argv at most 8 strings of
// at most 4096 chars each; stdin at most 10 KB).
const runArgvSchema = v.optional(
	v.pipe(v.array(v.pipe(v.string(), v.maxLength(4096))), v.maxLength(8)),
);
const runStdinSchema = v.optional(v.pipe(v.string(), v.maxLength(10 * 1024)));

const answerValueSchema = v.object({
	picked: v.optional(stepIndex),
	fill: v.optional(v.record(v.string(), stepIndex)),
	editorText: v.optional(v.pipe(v.string(), v.maxLength(1024 * 1024))),
	runArgv: runArgvSchema,
	runStdin: runStdinSchema,
	files: projectFilesSchema,
	order: v.optional(v.array(v.pipe(v.string(), v.minLength(1), v.maxLength(80)))),
	pairs: v.optional(v.record(v.string(), v.string())),
	spotLine: v.optional(stepIndex),
	recallChoice: v.optional(v.record(v.string(), stepIndex)),
	recallText: v.optional(
		v.record(v.string(), v.pipe(v.string(), v.maxLength(10000))),
	),
	revealed: v.optional(v.boolean()),
	skipped: v.optional(v.boolean()),
	checked: v.optional(v.boolean()),
	attested: v.optional(v.boolean()),
	verified: v.optional(v.boolean()),
	attestedText: v.optional(v.pipe(v.string(), v.maxLength(1024 * 1024))),
	verifiedText: v.optional(v.pipe(v.string(), v.maxLength(1024 * 1024))),
	examFirstAttempt: v.optional(v.boolean()),
	examDeadlineEpochMs: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
	updatedAt: isoString,
});

const progressExportSchema = v.object({
	schema: v.literal(1),
	exportedAt: isoString,
	finished: v.pipe(
		v.record(
			v.pipe(
				v.string(),
				v.regex(/^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/, 'expected a lesson key like go/01-hello'),
			),
			finishedValueSchema,
		),
		v.check((rec) => Object.keys(rec).length <= 5000, 'at most 5000 finished lessons'),
	),
	answers: v.pipe(
		v.record(
			v.pipe(
				v.string(),
				v.regex(
					/^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*#\d+$/,
					'expected an answer key like go/01-hello#2',
				),
			),
			answerValueSchema,
		),
		v.check((rec) => Object.keys(rec).length <= 10000, 'at most 10000 answers'),
	),
	settings: v.object({
		reducedMotion: v.optional(v.picklist(['system', 'reduce', 'full'])),
	}),
});

function sortedRecord<T>(entries: Array<[string, T]>): Record<string, T> {
	const out: Record<string, T> = {};
	for (const [k, val] of entries.sort((a, b) => a[0].localeCompare(b[0]))) out[k] = val;
	return out;
}

export function serializeProgress(input: {
	finished: FinishedRecord[];
	answers: AnswerRecord[];
	settings: SettingsRecord[];
}): string {
	const data: ProgressExport = {
		schema: 1,
		exportedAt: new Date().toISOString(),
		finished: sortedRecord(
			input.finished.map((r) => [
				r.id,
				{ finishedAt: r.finishedAt, skipped: r.skipped, attested: r.attested, verified: r.verified },
			] as [string, FinishedValue]),
		),
		answers: sortedRecord(
			input.answers.map((r) => {
				const value: AnswerValue = { updatedAt: r.updatedAt };
				if (r.picked !== undefined) value.picked = r.picked;
				if (r.fill !== undefined) value.fill = r.fill;
				if (r.editorText !== undefined) value.editorText = r.editorText;
				if (r.files !== undefined) value.files = r.files;
				if (r.order !== undefined) value.order = r.order;
				if (r.pairs !== undefined) value.pairs = r.pairs;
				if (r.spotLine !== undefined) value.spotLine = r.spotLine;
				if (r.recallChoice !== undefined) value.recallChoice = r.recallChoice;
				if (r.recallText !== undefined) value.recallText = r.recallText;
				if (r.revealed !== undefined) value.revealed = r.revealed;
				if (r.skipped !== undefined) value.skipped = r.skipped;
				if (r.checked !== undefined) value.checked = r.checked;
				if (r.attested !== undefined) value.attested = r.attested;
				if (r.verified !== undefined) value.verified = r.verified;
				if (r.attestedText !== undefined) value.attestedText = r.attestedText;
				if (r.verifiedText !== undefined) value.verifiedText = r.verifiedText;
				if (r.examFirstAttempt !== undefined) value.examFirstAttempt = r.examFirstAttempt;
				if (r.examDeadlineEpochMs !== undefined) value.examDeadlineEpochMs = r.examDeadlineEpochMs;
				if (r.runArgv !== undefined) value.runArgv = r.runArgv;
				if (r.runStdin !== undefined) value.runStdin = r.runStdin;
				return [r.id, value] as [string, AnswerValue];
			}),
		),
		settings: {},
	};
	const motion = input.settings.find((s) => s.id === 'reducedMotion')?.reducedMotion;
	if (motion !== undefined) data.settings.reducedMotion = motion;
	return JSON.stringify(data, null, 2);
}

export function parseProgress(text: string): ProgressExport {
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch (err) {
		throw new Error(
			'Invalid progress file: (root) — not valid JSON: ' + (err instanceof Error ? err.message : String(err)),
		);
	}
	const result = v.safeParse(progressExportSchema, raw);
	if (!result.success) {
		const issue = result.issues[0];
		if (issue) {
			const path = issue.path?.map((p) => String(p.key)).join('.') || '(root)';
			throw new Error('Invalid progress file: ' + path + ' — ' + issue.message);
		}
		throw new Error('Invalid progress file: (root) — wrong shape');
	}
	return result.output as ProgressExport;
}

export async function progressExportText(): Promise<string> {
	const { loadProgress } = await import('./store');
	return serializeProgress(await loadProgress());
}

export async function downloadProgressExport(): Promise<void> {
	const text = await progressExportText();
	const blob = new Blob([text], { type: 'application/json' });
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement('a');
	anchor.href = url;
	anchor.download = 'stepwise-progress.json';
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	URL.revokeObjectURL(url);
}

export function progressCounts(data: ProgressExport): ProgressCounts {
	return {
		finished: Object.keys(data.finished).length,
		answers: Object.keys(data.answers).length,
	};
}

function stampTime(stamp: string | undefined, fallback: string): number {
	const value = Date.parse(stamp ?? fallback);
	return Number.isNaN(value) ? 0 : value;
}

// Newer timestamp wins; a missing timestamp falls back to that file's
// exportedAt. Ties go to the incoming copy, so re-importing a file is stable.
function pickLater<T>(
	currentValue: T | undefined,
	currentStamp: string | undefined,
	currentExportedAt: string,
	incomingValue: T | undefined,
	incomingStamp: string | undefined,
	incomingExportedAt: string,
): T | undefined {
	if (currentValue === undefined) return incomingValue;
	if (incomingValue === undefined) return currentValue;
	return stampTime(incomingStamp, incomingExportedAt) >= stampTime(currentStamp, currentExportedAt)
		? incomingValue
		: currentValue;
}

export function mergeProgress(current: ProgressExport, incoming: ProgressExport): ProgressExport {
	const finished: Record<string, FinishedValue> = {};
	for (const id of new Set([...Object.keys(current.finished), ...Object.keys(incoming.finished)])) {
		const value = pickLater(
			current.finished[id],
			current.finished[id]?.finishedAt,
			current.exportedAt,
			incoming.finished[id],
			incoming.finished[id]?.finishedAt,
			incoming.exportedAt,
		);
		if (value !== undefined) finished[id] = value;
	}
	const answers: Record<string, AnswerValue> = {};
	for (const id of new Set([...Object.keys(current.answers), ...Object.keys(incoming.answers)])) {
		const value = pickLater(
			current.answers[id],
			current.answers[id]?.updatedAt,
			current.exportedAt,
			incoming.answers[id],
			incoming.answers[id]?.updatedAt,
			incoming.exportedAt,
		);
		if (value !== undefined) answers[id] = value;
	}
	// Settings carry no timestamp, so this device's choice wins when it has one.
	const settings: ProgressExport['settings'] = {};
	const reducedMotion = current.settings.reducedMotion ?? incoming.settings.reducedMotion;
	if (reducedMotion !== undefined) settings.reducedMotion = reducedMotion;
	return {
		schema: 1,
		exportedAt: new Date().toISOString(),
		finished,
		answers,
		settings,
	};
}

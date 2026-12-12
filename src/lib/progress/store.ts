import { createDB } from 'svelte-idb';
import type { Database } from 'svelte-idb';
import type {
	AnswerRecord,
	FinishedRecord,
	ProgressExport,
	ReducedMotion,
	SettingsRecord,
} from './exportImport';

export type { AnswerRecord, FinishedRecord, ProgressExport, ReducedMotion, SettingsRecord };

export const REDUCED_MOTION_KEY = 'reducedMotion';

export function lessonKey(trackId: string, lessonId: string): string {
	return trackId + '/' + lessonId;
}

export function positionKey(fullLessonKey: string): string {
	return 'position:' + fullLessonKey;
}

export function answerKey(fullLessonKey: string, stepIndex: number): string {
	return fullLessonKey + '#' + stepIndex;
}

type ProgressDatabase = Database<{
	finished: { keyPath: 'id' };
	answers: { keyPath: 'id' };
	settings: { keyPath: 'id' };
}>;

let dbInstance: ProgressDatabase | null = null;

function isBrowser(): boolean {
	return typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
}

function getDb(): ProgressDatabase | null {
	if (!isBrowser()) return null;
	if (!dbInstance) {
		dbInstance = createDB({
			name: 'stepwise',
			version: 1,
			stores: {
				finished: { keyPath: 'id' },
				answers: { keyPath: 'id' },
				settings: { keyPath: 'id' },
			},
		}) as ProgressDatabase;
	}
	return dbInstance;
}

function asRecord<T>(value: unknown): T {
	return value as T;
}

export async function getFinishedRecord(key: string): Promise<FinishedRecord | undefined> {
	const db = getDb();
	if (!db) return undefined;
	const rec = await db.finished.get(key);
	return rec === undefined ? undefined : asRecord<FinishedRecord>(rec);
}

export async function putFinishedRecord(record: FinishedRecord): Promise<void> {
	const db = getDb();
	if (!db) return;
	await db.finished.put(asRecord<Record<string, unknown>>(record));
}

export async function getAnswerRecord(key: string): Promise<AnswerRecord | undefined> {
	const db = getDb();
	if (!db) return undefined;
	const rec = await db.answers.get(key);
	return rec === undefined ? undefined : asRecord<AnswerRecord>(rec);
}

export async function putAnswerRecord(record: AnswerRecord): Promise<void> {
	const db = getDb();
	if (!db) return;
	await db.answers.put(asRecord<Record<string, unknown>>(record));
}

export interface LoadedProgress {
	finished: FinishedRecord[];
	answers: AnswerRecord[];
	settings: SettingsRecord[];
}

export async function loadProgress(): Promise<LoadedProgress> {
	const db = getDb();
	if (!db) return { finished: [], answers: [], settings: [] };
	const [finished, answers, settings] = await Promise.all([
		db.finished.getAll(),
		db.answers.getAll(),
		db.settings.getAll(),
	]);
	return {
		finished: finished as unknown as FinishedRecord[],
		answers: answers as unknown as AnswerRecord[],
		settings: settings as unknown as SettingsRecord[],
	};
}

export async function getReducedMotion(): Promise<ReducedMotion | undefined> {
	const db = getDb();
	if (!db) return undefined;
	const rec = (await db.settings.get(REDUCED_MOTION_KEY)) as unknown as
		| SettingsRecord
		| undefined;
	return rec?.reducedMotion;
}

export async function putReducedMotion(value: ReducedMotion): Promise<void> {
	const db = getDb();
	if (!db) return;
	const record: SettingsRecord = { id: REDUCED_MOTION_KEY, reducedMotion: value };
	await db.settings.put(asRecord<Record<string, unknown>>(record));
}

// Generic settings-store helpers: any JSON-serializable value under any key
// (for example the landing demo pick or a per-lesson step position). These
// records are never exported; serializeProgress reads only reducedMotion.
export async function getSettingValue<T>(key: string): Promise<T | undefined> {
	const db = getDb();
	if (!db) return undefined;
	const rec = (await db.settings.get(key)) as unknown as SettingsRecord | undefined;
	return rec?.value as T | undefined;
}

export async function putSettingValue(key: string, value: unknown): Promise<void> {
	const db = getDb();
	if (!db) return;
	const record: SettingsRecord = { id: key, value };
	await db.settings.put(asRecord<Record<string, unknown>>(record));
}

export async function deleteSettingValue(key: string): Promise<void> {
	const db = getDb();
	if (!db) return;
	await db.settings.delete(key);
}

export async function clearProgress(): Promise<void> {
	const db = getDb();
	if (!db) return;
	await db.finished.clear();
	await db.answers.clear();
	await db.settings.clear();
}

async function writeProgressData(data: ProgressExport): Promise<void> {
	for (const [id, value] of Object.entries(data.finished)) {
		await putFinishedRecord({ id, ...value });
	}
	for (const [id, value] of Object.entries(data.answers)) {
		await putAnswerRecord({ id, ...value });
	}
	if (data.settings.reducedMotion !== undefined) {
		await putReducedMotion(data.settings.reducedMotion);
	}
}

function loadedToExport(loaded: LoadedProgress): ProgressExport {
	const finished: ProgressExport['finished'] = {};
	for (const r of loaded.finished) {
		const { id, ...value } = r;
		finished[id] = value;
	}
	const answers: ProgressExport['answers'] = {};
	for (const r of loaded.answers) {
		const { id, ...value } = r;
		answers[id] = value;
	}
	const settings: ProgressExport['settings'] = {};
	const motion = loaded.settings.find((s) => s.id === REDUCED_MOTION_KEY)?.reducedMotion;
	if (motion !== undefined) settings.reducedMotion = motion;
	return { schema: 1, exportedAt: new Date().toISOString(), finished, answers, settings };
}

export async function replaceProgress(data: ProgressExport): Promise<void> {
	const db = getDb();
	if (!db) return;
	// L13: snapshot current stores in memory first. On any write failure,
	// attempt a best-effort rollback to the snapshot, then throw a named error.
	// IndexedDB has no cross-store transaction here, so rollback is best effort
	// and documented as such; the thrown error names replaceProgress.
	const snapshot = loadedToExport(await loadProgress());
	try {
		await clearProgress();
		await writeProgressData(data);
	} catch (err) {
		try {
			await clearProgress();
			await writeProgressData(snapshot);
		} catch { /* best-effort rollback failed too; original error still reported */ }
		throw new Error('replaceProgress failed; attempted rollback to previous progress: ' + (err instanceof Error ? err.message : String(err)));
	}
}

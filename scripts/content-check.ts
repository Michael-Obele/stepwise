import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import * as v from 'valibot';
import { lessonSchema, moduleSchema, trackSchema } from '../src/lib/content/schema';
import { profileForRun, profileForTest, runProfile } from '../src/lib/runner/profiles';
import type { Lesson, Module, Normalize, Track } from '../src/lib/content/types';

const root = process.argv[2] ?? join(process.cwd(), 'content');
const failures: string[] = [];
const skips: string[] = [];
const sizes: { path: string; bytes: number }[] = [];
let lessonsChecked = 0;

function fail(at: string, msg: string): void {
	failures.push(at + ': ' + msg);
}

function parseWith<T>(schema: v.GenericSchema<T>, data: unknown, at: string): T | null {
	const r = v.safeParse(schema, data);
	if (!r.success) {
		for (const issue of r.issues) {
			const path = issue.path?.map((p) => String(p.key)).join('.') ?? '(root)';
			fail(at, path + ' — ' + issue.message);
		}
		return null;
	}
	return r.output;
}

async function readJson(path: string): Promise<unknown> {
	return JSON.parse(await readFile(path, 'utf8'));
}

function normalizeText(text: string, n?: Normalize): string {
	let out = n?.trim === false ? text : text.trim();
	if (n?.sortLines) out = out.split('\n').map((l) => l.trim()).sort().join('\n');
	return out;
}

function outputsMatch(actual: string, expected: string, n?: Normalize): boolean {
	if (n?.numericTolerance != null) {
		const num = /-?\d+(\.\d+)?/g;
		const aNums = actual.match(num) ?? [];
		const eNums = expected.match(num) ?? [];
		if (aNums.length !== eNums.length) return false;
		const strip = (s: string) => s.replace(num, '#');
		if (strip(actual) !== strip(expected)) return false;
		return aNums.every((a, i) => Math.abs(Number(a) - Number(eNums[i])) <= (n.numericTolerance as number));
	}
	return normalizeText(actual, n) === normalizeText(expected, n);
}

function wordCount(s: string): number {
	return s.trim().split(/\s+/).filter(Boolean).length;
}

function checkAcyclic(concepts: { id: string; prerequisites: string[] }[], at: string): void {
	const graph = new Map(concepts.map((c) => [c.id, c.prerequisites]));
	const state = new Map<string, number>();
	const visit = (id: string, trail: string[]): void => {
		const s = state.get(id) ?? 0;
		if (s === 1) {
			fail(at, 'prerequisite cycle: ' + [...trail, id].join(' -> '));
			return;
		}
		if (s === 2) return;
		state.set(id, 1);
		for (const p of graph.get(id) ?? []) visit(p, [...trail, id]);
		state.set(id, 2);
	};
	for (const c of concepts) visit(c.id, []);
}

function checkSequence(lesson: Lesson, at: string): void {
	const types = lesson.steps.map((s) => s.type);
	const firstTeach = types.findIndex((t) => t === 'showCode' || t === 'diagram');
	const firstPredict = types.findIndex((t) => t === 'predict' || t === 'quiz');
	const firstRun = types.findIndex((t) => t === 'run');
	const firstDo = types.findIndex((t) => t === 'fill' || t === 'edit');
	if (firstTeach === -1) fail(at, 'sequence: needs a showCode or diagram step');
	if (firstPredict === -1) fail(at, 'sequence: needs a predict or quiz step');
	if (firstTeach !== -1 && firstPredict !== -1 && firstPredict < firstTeach) {
		fail(at, 'sequence: predict/quiz must come after the first teach step');
	}
	if (firstRun !== -1 && firstPredict !== -1 && firstRun < firstPredict) {
		fail(at, 'sequence: predict/quiz must come before the first run step');
	}
	if (firstDo === -1) fail(at, 'sequence: needs a fill or edit step');
	if (types[types.length - 1] !== 'recap') fail(at, 'sequence: last step must be recap');
}

function checkChoices(at: string, choices: string[], answerIndex: number, whyOthers: string[]): void {
	if (new Set(choices).size !== choices.length) fail(at, 'choices must be unique');
	if (answerIndex < 0 || answerIndex >= choices.length) fail(at, 'answerIndex out of range: ' + answerIndex);
	if (whyOthers.length !== choices.length - 1) {
		fail(at, 'whyOthers length must be choices-1 (' + (choices.length - 1) + '), got ' + whyOthers.length);
	}
}

async function runAndCompare(
	track: Track,
	at: string,
	code: string,
	expected: string,
	normalize: Normalize | undefined,
	what: string,
	accepts?: string[],
): Promise<void> {
	const profile = profileForRun(track.profile);
	if (!profile) {
		skips.push(at + ': ' + what + ' compile-run SKIPPED (no runner profile for ' + track.id + ' yet; track imports fine, code steps are unverified until a profile is added)');
		return;
	}
	const r = await runProfile(profile, { code });
	if (r.kind === 'tool-missing') {
		skips.push(at + ': ' + what + ' compile-run SKIPPED (tool missing: ' + profile + ', reinstall recorded at M4)');
		return;
	}
	if (r.kind === 'timeout') {
		fail(at, what + ' timed out at ' + r.limitSeconds + 's');
		return;
	}
	if (r.kind !== 'ran') {
		fail(at, what + ' runner returned ' + r.kind);
		return;
	}
	if (r.stderr.trim() !== '' && normalizeText(r.stdout) === '') {
		fail(at, what + ' produced no stdout; stderr: ' + r.stderr.trim().slice(0, 200));
		return;
	}
	const accepted = accepts?.filter((a) => outputsMatch(r.stdout, a, normalize)) ?? [];
	if (!outputsMatch(r.stdout, expected, normalize) && accepted.length === 0) {
		fail(
			at,
			what +
				' output mismatch. expected ' +
				JSON.stringify(normalizeText(expected, normalize).slice(0, 120)) +
				(accepts ? ' or any acceptOutputs entry ' + JSON.stringify(accepts) : '') +
				' got ' +
				JSON.stringify(normalizeText(r.stdout, normalize).slice(0, 120)),
		);
	}
}

async function checkLessonCode(track: Track, lesson: Lesson, at: string): Promise<void> {
	for (let i = 0; i < lesson.steps.length; i++) {
		const step = lesson.steps[i];
		const sat = at + ' step[' + i + '] (' + step.type + ')';
		if (step.type === 'showCode' && step.expectedOutput !== undefined) {
			await runAndCompare(track, sat, step.code, step.expectedOutput, step.normalize, 'showCode');
		} else if (step.type === 'predict') {
			const correct = step.choices[step.answerIndex];
			if (correct !== undefined && step.acceptOutputs !== undefined && !step.acceptOutputs.some((a) => outputsMatch(correct, a, step.normalize))) {
				fail(sat, 'predict acceptOutputs does not include the correct choice ' + JSON.stringify(correct) + '; the correct choice must be among acceptOutputs (normalized)');
			}
			await runAndCompare(track, sat, step.code, correct, step.normalize, 'predict');
		} else if (step.type === 'run') {
			await runAndCompare(track, sat, step.code, step.expectedOutput, step.normalize, 'run', step.acceptOutputs);
		} else if (step.type === 'fill') {
			let completed = step.code;
			for (const blank of step.blanks) {
				const marker = '{{' + blank.id + '}}';
				if (!completed.includes(marker)) fail(sat, 'fill marker missing in code: ' + marker);
				completed = completed.replaceAll(marker, blank.choices[blank.answerIndex]);
			}
			await runAndCompare(track, sat, completed, step.expectedOutput, step.normalize, 'fill', step.acceptOutputs);
		} else if (step.type === 'edit') {
			const testProfile = profileForTest(track.profile);
			if (!testProfile) {
				skips.push(sat + ': edit compile-run SKIPPED (no runner profile for ' + track.id + ' yet; track imports fine, code steps are unverified until a profile is added)');
				continue;
			}
			const profile = testProfile;
			const merged: Record<string, string> = {};
			for (const t of step.tests) Object.assign(merged, t.files);
			const sol = await runProfile(profile, { code: step.solution, testFiles: merged });
			if (sol.kind === 'tool-missing') {
				skips.push(sat + ': edit compile-run SKIPPED (tool missing: ' + profile + ')');
			} else if (sol.kind !== 'tests-passed') {
				fail(sat, 'edit solution must pass tests, got ' + sol.kind + (sol.kind === 'tests-failed' ? ': ' + sol.detail.slice(0, 300) : ''));
			}
			const start = await runProfile(profile, { code: step.starter, testFiles: merged });
			if (start.kind === 'tool-missing') {
				skips.push(sat + ': edit starter check SKIPPED (tool missing: ' + profile + ')');
			} else if (start.kind === 'tests-passed') {
				fail(sat, 'edit starter already passes tests; the task proves nothing');
			}
		}
	}
}

async function main(): Promise<void> {
	const trackIds = (await readdir(root, { withFileTypes: true }))
		.filter((d) => d.isDirectory())
		.map((d) => d.name)
		.sort();
	for (const trackId of trackIds) {
		const trackAt = 'content/' + trackId + '/track.json';
		const track = parseWith(trackSchema, await readJson(join(root, trackId, 'track.json')), trackAt);
		if (!track) continue;
		if (track.id !== trackId) fail(trackAt, 'id must match folder name ' + trackId);
		const allConcepts: { id: string; prerequisites: string[] }[] = [];
		for (const moduleId of track.modules) {
			const moduleAt = 'content/' + trackId + '/' + moduleId + '/module.json';
			const mod = parseWith(moduleSchema, await readJson(join(root, trackId, 'modules', moduleId, 'module.json')), moduleAt) as Module | null;
			if (!mod) continue;
			if (mod.id !== moduleId) fail(moduleAt, 'id must match folder name ' + moduleId);
			for (const c of mod.concepts) allConcepts.push(c);
			for (const lessonId of mod.lessons) {
				const lessonPath = join(root, trackId, 'modules', moduleId, 'lessons', lessonId + '.json');
				const at = lessonPath.replace(process.cwd() + '/', '');
				const st = await stat(lessonPath).catch(() => null);
				if (!st) {
					fail(at, 'listed lesson file missing');
					continue;
				}
				sizes.push({ path: at, bytes: st.size });
				if (st.size > 100_000) fail(at, 'file over 100 KB: ' + st.size);
				const lesson = parseWith(lessonSchema, await readJson(lessonPath), at) as Lesson | null;
				if (!lesson) continue;
				lessonsChecked++;
				if (lesson.id !== lessonId) fail(at, 'id must match file name ' + lessonId);
				if (!mod.concepts.some((c) => c.id === lesson.concept)) {
					fail(at, 'concept not in module concepts: ' + lesson.concept);
				}
				lesson.steps.forEach((s, i) => {
					if (wordCount(s.say) > 60) fail(at + ' step[' + i + ']', 'say over 60 words: ' + wordCount(s.say));
					if (s.type === 'predict' || s.type === 'quiz') checkChoices(at + ' step[' + i + ']', s.choices, s.answerIndex, s.whyOthers);
					if (s.type === 'fill') {
						for (const b of s.blanks) checkChoices(at + ' step[' + i + ']', b.choices, b.answerIndex, [b.why].slice(0, Math.max(0, b.choices.length - 1)).concat(Array(Math.max(0, b.choices.length - 2)).fill('')));
					}
					if (s.type === 'diagram') {
						const ids = new Set(s.visual.nodes.map((n) => n.id));
						if (ids.size !== s.visual.nodes.length) fail(at + ' step[' + i + ']', 'diagram node ids must be unique');
						for (const e of s.visual.edges) {
							if (!ids.has(e.from) || !ids.has(e.to)) fail(at + ' step[' + i + ']', 'diagram edge endpoint missing: ' + e.from + ' -> ' + e.to);
						}
						for (const h of s.visual.highlights) {
							for (const hid of h) if (!ids.has(hid)) fail(at + ' step[' + i + ']', 'diagram highlight id missing: ' + hid);
						}
						const covered = new Set(s.visual.highlights.flat());
						for (const n of s.visual.nodes) if (!covered.has(n.id)) fail(at + ' step[' + i + ']', 'diagram node never highlighted: ' + n.id);
					}
				});
				checkSequence(lesson, at);
				await checkLessonCode(track, lesson, at);
			}
		}
		const conceptIds = new Set(allConcepts.map((c) => c.id));
		for (const c of allConcepts) {
			for (const p of c.prerequisites) {
				if (!conceptIds.has(p)) fail('content/' + trackId, 'concept ' + c.id + ' prerequisite missing: ' + p);
			}
		}
		checkAcyclic(allConcepts, 'content/' + trackId);
	}
	sizes.sort((a, b) => b.bytes - a.bytes);
	console.log('lessons checked: ' + lessonsChecked);
	console.log('largest lesson files: ' + sizes.slice(0, 3).map((s) => s.path + ' (' + s.bytes + ' B)').join(', '));
	for (const s of skips) console.log('SKIP ' + s);
	if (failures.length > 0) {
		console.log('FAILURES (' + failures.length + '):');
		for (const f of failures) console.log('  ' + f);
		process.exit(1);
	}
	console.log('content:check PASS (skips: ' + skips.length + ', failures: 0)');
}

await main();
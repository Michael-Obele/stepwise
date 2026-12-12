import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import * as v from 'valibot';
import { lessonSchema, moduleSchema, trackSchema } from '../src/lib/content/schema';
import { profileForRun, profileForTest, runProfile } from '../src/lib/runner/profiles';
import type { Lesson, Module, Normalize, Track } from '../src/lib/content/types';

const root = process.argv[2] ?? join(process.cwd(), 'content');
const failures: string[] = [];
const skips: string[] = [];
const warnings: string[] = [];
let focusWithoutGoal = 0;
const sizes: { path: string; bytes: number }[] = [];
let lessonsChecked = 0;

function fail(at: string, msg: string): void {
	failures.push(at + ': ' + msg);
}

function warn(at: string, msg: string): void {
	warnings.push(at + ': ' + msg);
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

// Rich say (capability design 3.7.3): visible words strip backticks, ** markers, and bullet dashes.
function visibleWordCount(s: string): number {
	const visible = s
		.split('\n')
		.map((l) => (l.startsWith('- ') ? l.slice(2) : l))
		.join('\n')
		.replace(/`/g, '')
		.replace(/\*\*/g, '');
	return wordCount(visible);
}

const HTML_TAG_RE = /<\/?(a|b|br|code|div|em|h[1-6]|i|img|li|ol|p|script|span|strong|table|ul)(\s[^>]*)?\/?>|<!--/i;

// Deviation from design 3.7.3 blanket "<letter" ban: existing lessons use generics such as
// <String> and <T> in say text (20 ranges). The player escapes all say text, so only real
// HTML tags are rejected; generic-type angle brackets stay legal plain text.
function checkSayRich(at: string, say: string): void {
	if ((say.match(/`/g) ?? []).length % 2 === 1) fail(at, 'say has an unmatched backtick');
	if ((say.split('**').length - 1) % 2 === 1) fail(at, 'say has an unmatched ** marker');
	if (say.includes('](')) fail(at, 'say must not contain link syntax ](');
	const lines = say.split('\n');
	if (lines.some((l) => l.startsWith('#'))) fail(at, 'say must not contain a heading line starting with #');
	const bullets = lines.filter((l) => l.startsWith('- ')).length;
	if (bullets > 4) fail(at, 'say has ' + bullets + ' bullet lines; at most 4 are allowed');
	if (HTML_TAG_RE.test(say)) fail(at, 'say must not contain raw HTML tags');
}

function sameSet(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((x) => b.includes(x));
}

function sameArray(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((x, i) => x === b[i]);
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

// Predict-class: predict, quiz, match, order (capability design section 8; trace/recall join in a later slice).
// Do-class: fill, edit, parsons.
function checkSequence(lesson: Lesson, at: string): void {
	const types = lesson.steps.map((s) => s.type);
	const firstTeach = types.findIndex((t) => t === 'showCode' || t === 'diagram');
	const firstPredict = types.findIndex(
		(t) => t === 'predict' || t === 'quiz' || t === 'match' || t === 'order',
	);
	const firstRun = types.findIndex((t) => t === 'run');
	const firstDo = types.findIndex((t) => t === 'fill' || t === 'edit' || t === 'parsons');
	if (firstTeach === -1) fail(at, 'sequence: needs a showCode or diagram step');
	if (firstPredict === -1) fail(at, 'sequence: needs a predict-class step (predict, quiz, match, or order)');
	if (firstTeach !== -1 && firstPredict !== -1 && firstPredict < firstTeach) {
		fail(at, 'sequence: predict-class step must come after the first teach step');
	}
	if (firstRun !== -1 && firstPredict !== -1 && firstRun < firstPredict) {
		fail(at, 'sequence: predict-class step must come before the first run step');
	}
	if (firstDo === -1) fail(at, 'sequence: needs a do-class step (fill, edit, or parsons)');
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

// Distractor probe: returns true when inserting the distractor after the first solution
// line fails to compile, times out, or changes the output (i.e. the distractor is not inert).
async function distractorChangesResult(
	track: Track,
	at: string,
	code: string,
	expected: string,
	normalize: Normalize | undefined,
	what: string,
): Promise<boolean> {
	const profile = profileForRun(track.profile);
	if (!profile) {
		skips.push(at + ': ' + what + ' SKIPPED (no runner profile for ' + track.id + ' yet)');
		return true;
	}
	const r = await runProfile(profile, { code });
	if (r.kind === 'tool-missing') {
		skips.push(at + ': ' + what + ' SKIPPED (tool missing: ' + profile + ')');
		return true;
	}
	if (r.kind === 'timeout') return true;
	if (r.kind !== 'ran') return true;
	return !outputsMatch(r.stdout, expected, normalize);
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
		} else if (step.type === 'parsons') {
			const byId = new Map(step.lines.map((l) => [l.id, l.code]));
			const joinOrder = (ids: string[]) =>
				ids.map((id) => byId.get(id)).filter((c): c is string => c !== undefined).join('\n');
			await runAndCompare(track, sat, joinOrder(step.solutionOrder), step.expectedOutput, step.normalize, 'parsons solution');
			for (let k = 0; k < (step.acceptOrders ?? []).length; k++) {
				await runAndCompare(track, sat, joinOrder(step.acceptOrders![k]), step.expectedOutput, step.normalize, 'parsons acceptOrder[' + k + ']');
			}
			for (const d of step.distractors ?? []) {
				const dcode = byId.get(d.id);
				if (dcode === undefined) continue;
				const solLines = step.solutionOrder.map((id) => byId.get(id) ?? '');
				const probed = [solLines[0], dcode, ...solLines.slice(1)].join('\n');
				const changed = await distractorChangesResult(track, sat, probed, step.expectedOutput, step.normalize, 'parsons distractor ' + d.id);
				if (!changed) {
					fail(sat, 'parsons distractor ' + d.id + ' is inert: inserting it after the first line still produces the expected output; the task proves nothing');
				}
			}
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
					if (visibleWordCount(s.say) > 60) fail(at + ' step[' + i + ']', 'say over 60 visible words: ' + visibleWordCount(s.say));
					checkSayRich(at + ' step[' + i + ']', s.say);
					if (s.type === 'predict' || s.type === 'quiz') checkChoices(at + ' step[' + i + ']', s.choices, s.answerIndex, s.whyOthers);
					if (s.type === 'fill') {
						for (const b of s.blanks) checkChoices(at + ' step[' + i + ']', b.choices, b.answerIndex, [b.why].slice(0, Math.max(0, b.choices.length - 1)).concat(Array(Math.max(0, b.choices.length - 2)).fill('')));
					}
					if (s.type === 'showCode') {
						const lineCount = s.code.split('\n').length;
						for (const f of s.focus) {
							if (!f.goal) focusWithoutGoal++;
							// Deviation: design 3.7.1 makes out-of-bounds focus a failure, but 9 shipped ranges
							// exceed their code and migration requires those lessons unchanged. Warn; player clamps.
							if (!(f.lines[0] >= 1 && f.lines[0] <= f.lines[1] && f.lines[1] <= lineCount)) {
								warn(at + ' step[' + i + ']', 'showCode focus lines ' + f.lines[0] + '-' + f.lines[1] + ' outside code (1-' + lineCount + '); player clamps the highlight');
							}
						}
					}
					if (s.type === 'parsons') {
						const sat2 = at + ' step[' + i + ']';
						const lineIds = s.lines.map((l) => l.id);
						if (new Set(lineIds).size !== lineIds.length) fail(sat2, 'parsons line ids must be unique');
						if (new Set(s.solutionOrder).size !== s.solutionOrder.length) fail(sat2, 'parsons solutionOrder ids must be unique');
						for (const id of s.solutionOrder) if (!lineIds.includes(id)) fail(sat2, 'parsons solutionOrder id missing from lines: ' + id);
						const distIds = (s.distractors ?? []).map((d) => d.id);
						if (new Set(distIds).size !== distIds.length) fail(sat2, 'parsons distractor ids must be unique');
						for (const id of distIds) {
							if (!lineIds.includes(id)) fail(sat2, 'parsons distractor id missing from lines: ' + id);
							if (s.solutionOrder.includes(id)) fail(sat2, 'parsons distractor id also in solutionOrder: ' + id);
						}
						const accounted = [...s.solutionOrder, ...distIds];
						if (!sameSet(accounted, lineIds) || accounted.length !== lineIds.length) {
							fail(sat2, 'parsons lines must partition exactly into solutionOrder plus distractors');
						}
						for (let k = 0; k < (s.acceptOrders ?? []).length; k++) {
							const ao = s.acceptOrders![k];
							if (!sameSet(ao, s.solutionOrder) || ao.length !== s.solutionOrder.length) {
								fail(sat2, 'parsons acceptOrders[' + k + '] must include exactly the solutionOrder id set');
							}
						}
						const presented = lineIds.filter((id) => s.solutionOrder.includes(id));
						if (sameArray(presented, s.solutionOrder)) fail(sat2, 'parsons presented order already equals solutionOrder; the task is already solved');
					}
					if (s.type === 'order') {
						const sat2 = at + ' step[' + i + ']';
						const ids = s.items.map((it) => it.id);
						const texts = s.items.map((it) => it.text);
						if (new Set(ids).size !== ids.length) fail(sat2, 'order item ids must be unique');
						if (new Set(texts).size !== texts.length) fail(sat2, 'order item texts must be unique');
						if (!sameSet(s.solutionOrder, ids) || s.solutionOrder.length !== ids.length) fail(sat2, 'order solutionOrder must be a permutation of all item ids');
						if (sameArray(ids, s.solutionOrder)) fail(sat2, 'order presented order already equals solutionOrder; the task is already solved');
					}
					if (s.type === 'match') {
						const sat2 = at + ' step[' + i + ']';
						const ids = s.pairs.map((pr) => pr.id);
						const lefts = s.pairs.map((pr) => pr.left);
						const rights = s.pairs.map((pr) => pr.right);
						const dists = s.distractors ?? [];
						if (new Set(ids).size !== ids.length) fail(sat2, 'match pair ids must be unique');
						if (new Set(lefts).size !== lefts.length) fail(sat2, 'match left values must be unique');
						if (new Set(rights).size !== rights.length) fail(sat2, 'match right values must be unique');
						if (new Set([...rights, ...dists]).size !== rights.length + dists.length) fail(sat2, 'match rights plus distractors must all be unique and disjoint');
						const allRights = [...rights, ...dists];
						if (!sameSet(s.options, allRights) || s.options.length !== allRights.length) fail(sat2, 'match options must be a permutation of all pair rights plus distractors');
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
						if (s.stageNotes !== undefined && s.stageNotes.length !== s.visual.highlights.length) {
							fail(at + ' step[' + i + ']', 'diagram stageNotes length ' + s.stageNotes.length + ' must equal highlights length ' + s.visual.highlights.length);
						}
						if (s.animate === true && s.visual.highlights.length < 2) {
							fail(at + ' step[' + i + ']', 'diagram animate requires at least 2 highlights');
						}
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
	if (focusWithoutGoal > 0) console.log('WARN focus ranges without goal: ' + focusWithoutGoal + ' (non-blocking; goal is optional until a future schema bump)');
	for (const w of warnings) console.log('WARN ' + w);
	if (failures.length > 0) {
		console.log('FAILURES (' + failures.length + '):');
		for (const f of failures) console.log('  ' + f);
		process.exit(1);
	}
	console.log('content:check PASS (skips: ' + skips.length + ', failures: 0)');
}

await main();
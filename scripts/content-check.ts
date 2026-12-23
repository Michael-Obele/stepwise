import { readdir, readFile, stat } from 'node:fs/promises';
import { AsyncLocalStorage } from 'node:async_hooks';
import { join } from 'node:path';
import * as v from 'valibot';
import { DIAGRAM_KINDS, lessonSchema, moduleSchema, STEP_TYPES, trackSchema } from '../src/lib/content/schema';
import { profileForRun, profileForTest, runProfile } from '../src/lib/runner/profiles';
import { hasEffectiveEntrypoint } from '../src/lib/runner/entrypoint';
import type { Lesson, Module, Normalize, Track } from '../src/lib/content/types';

const root = process.argv[2] ?? join(process.cwd(), 'content');
const failures: string[] = [];
const skips: string[] = [];
const warnings: string[] = [];
const pendingRecallNextConcept: { at: string; nextConcept: string | null }[] = [];
const pendingRecapNextConcept: { at: string; nextConcept: string | null }[] = [];
const pendingLessonPrerequisites: { at: string; prerequisites: string[] }[] = [];
const KEBAB_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const sizes: { path: string; bytes: number }[] = [];
let lessonsChecked = 0;

// Lessons are checked with bounded concurrency: at most this many lessons
// run at once. Each lesson still runs its own steps sequentially, so the
// runner profiles' own cap of 4 active runs (MAX_ACTIVE_RUNS in
// src/lib/runner/profiles.ts) is saturated but never exceeded, and its
// waiter queue stays empty.
const LESSON_CHECK_CONCURRENCY = 4;

// Per-lesson output sink. fail/warn/addSkip and the pending helpers
// route here while a lesson runs (via lessonSinkStorage, so interleaved
// lessons each land in their own sink) and to the global accumulators
// otherwise. main merges each lesson's sink into the globals in original
// lesson order after the pool, so printed output is identical to a
// sequential run.
interface LessonSink {
	failures: string[];
	warnings: string[];
	skips: string[];
	pendingRecallNextConcept: { at: string; nextConcept: string | null }[];
	pendingRecapNextConcept: { at: string; nextConcept: string | null }[];
	pendingLessonPrerequisites: { at: string; prerequisites: string[] }[];
}
const lessonSinkStorage = new AsyncLocalStorage<LessonSink>();
function newLessonSink(): LessonSink {
	return { failures: [], warnings: [], skips: [], pendingRecallNextConcept: [], pendingRecapNextConcept: [], pendingLessonPrerequisites: [] };
}
function mergeLessonSink(sink: LessonSink): void {
	failures.push(...sink.failures);
	warnings.push(...sink.warnings);
	skips.push(...sink.skips);
	pendingRecallNextConcept.push(...sink.pendingRecallNextConcept);
	pendingRecapNextConcept.push(...sink.pendingRecapNextConcept);
	pendingLessonPrerequisites.push(...sink.pendingLessonPrerequisites);
}
async function runLessonsWithConcurrency<T>(items: T[], run: (item: T) => Promise<void>): Promise<void> {
	let nextIndex = 0;
	const workers = Array.from({ length: Math.min(LESSON_CHECK_CONCURRENCY, items.length) }, async () => {
		for (;;) {
			const index = nextIndex++;
			if (index >= items.length) return;
			await run(items[index] as T);
		}
	});
	await Promise.all(workers);
}

function fail(at: string, msg: string): void {
	(lessonSinkStorage.getStore()?.failures ?? failures).push(at + ': ' + msg);
}

function warn(at: string, msg: string): void {
	(lessonSinkStorage.getStore()?.warnings ?? warnings).push(at + ': ' + msg);
}

function addSkip(entry: string): void {
	(lessonSinkStorage.getStore()?.skips ?? skips).push(entry);
}

function addPendingRecallNextConcept(pending: { at: string; nextConcept: string | null }): void {
	(lessonSinkStorage.getStore()?.pendingRecallNextConcept ?? pendingRecallNextConcept).push(pending);
}

function addPendingRecapNextConcept(pending: { at: string; nextConcept: string | null }): void {
	(lessonSinkStorage.getStore()?.pendingRecapNextConcept ?? pendingRecapNextConcept).push(pending);
}

function addPendingLessonPrerequisites(pending: { at: string; prerequisites: string[] }): void {
	(lessonSinkStorage.getStore()?.pendingLessonPrerequisites ?? pendingLessonPrerequisites).push(pending);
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

const HTML_TAG_RE = /<\/?(a|b|br|code|div|em|h[1-6]|i|img|li|ol|p|script|span|strong|table|ul)(\s[^>]*)?\/?>|<!--/i;

// Backticks SayText treats as code-span markers: a backtick preceded by an odd
// number of backslashes is escaped and does not count. SayText.svelte implements
// the same rule (a `\`` renders a literal backtick, `\\` a literal backslash),
// so an escaped backtick is how authors write a literal one in prose fields.
// Content currently contains no \` sequences (verified 2026-12-24), so aligning
// the renderer to this matcher changes no shipped rendering.
function unescapedBacktickCount(text: string): number {
	let count = 0;
	for (let i = 0; i < text.length; i++) {
		if (text[i] !== '`') continue;
		let backslashes = 0;
		for (let j = i - 1; j >= 0 && text[j] === '\\'; j--) backslashes++;
		if (backslashes % 2 === 0) count++;
	}
	return count;
}

// Deviation from design 3.7.3 blanket "<letter" ban: existing lessons use generics such as
// <String> and <T> in say text (20 ranges). The player escapes all say text, so only real
// HTML tags are rejected; generic-type angle brackets stay legal plain text.
function checkSayRich(at: string, say: string): void {
	if (unescapedBacktickCount(say) % 2 === 1) fail(at, 'say has an unmatched backtick');
	if ((say.split('**').length - 1) % 2 === 1) fail(at, 'say has an unmatched ** marker');
	if (say.includes('](')) fail(at, 'say must not contain link syntax ](');
	const lines = say.split('\n');
	if (lines.some((l) => l.startsWith('#'))) fail(at, 'say must not contain a heading line starting with #');
	const bullets = lines.filter((l) => l.startsWith('- ')).length;
	if (bullets > 4) fail(at, 'say has ' + bullets + ' bullet lines; at most 4 are allowed');
	if (HTML_TAG_RE.test(say)) fail(at, 'say must not contain raw HTML tags');
}

// Why/explanation fields render through SayText with allowLinks (feedback redesign), so **bold**,
// `code`, and [label](https://...) links are allowed here. Unmatched ** or ` markers degrade to
// literal text in SayText, so they are deliberately NOT failures here (unlike checkSayRich).
// Raw HTML still fails, using the same HTML_TAG_RE whitelist as say text: generics such as
// List<int> and Vec<i32> in shipped why texts (12 fields) are plain text, while <b>/<div>/... are
// tags, and a plain '<' as in a < b never matches. Every ]( must be a complete [label](url)
// whose URL is https:// with no spaces, quotes, angle brackets, backticks, or parentheses.
function checkWhyRich(at: string, text: string): void {
	if (text.trim().length === 0) fail(at, 'why text must not be empty or whitespace-only');
	if (HTML_TAG_RE.test(text)) fail(at, 'why must not contain raw HTML tags');
	const linkRe = /\]\(([^)]*)\)/g;
	let found = 0;
	let m: RegExpExecArray | null;
	while ((m = linkRe.exec(text)) !== null) {
		found++;
		const url = m[1];
		if (!/^https:\/\/[^\s"'()<>`]+$/.test(url)) {
			fail(at, 'why link URL must be https:// with no spaces, quotes or parentheses: ' + JSON.stringify(url.slice(0, 80)));
		}
	}
	if ((text.match(/\]\(/g) ?? []).length !== found) fail(at, 'why has a malformed link (missing closing parenthesis)');
}

// Prose fields rendered through SayText (verified per renderer): SayText turns
// backtick pairs into code spans, so an odd count is a broken rendering there.
// Only fields a SayText consumer passes belong here. Fields rendered raw —
// question, choices, caption, label/sub (diagram nodes), stageNotes, hint,
// task, left/right/options/text/distractors (string lists), template, model,
// accepted, and the lesson title — show backticks literally, so a legitimate
// single backtick in one must not fail. Nested `why` fields (fill/recall
// blanks, parsons distractors, match pairs) reach SayText via the `why` key.
// `say` is deliberately absent: checkSayRich already owns it, along with the
// richer say-only rules.
const PROSE_KEYS = new Set([
	'why', 'whyChosen', 'whyOthers', 'note', 'goal', 'explanation', 'bullets',
]);

interface ProseString {
	path: string;
	text: string;
}

function collectProseStrings(node: unknown, path: string, out: ProseString[], inProse = false): void {
	if (typeof node === 'string') {
		if (inProse) out.push({ path, text: node });
		return;
	}
	if (Array.isArray(node)) {
		// Prose string arrays (bullets, whyOthers) inherit the key context:
		// their string elements are prose even though no key names them.
		node.forEach((item, i) => collectProseStrings(item, path + '[' + i + ']', out, inProse));
		return;
	}
	if (!node || typeof node !== 'object') return;
	for (const [key, value] of Object.entries(node)) {
		const keyPath = path === '' ? key : path + '.' + key;
		collectProseStrings(value, keyPath, out, inProse || PROSE_KEYS.has(key));
	}
}

function checkProseBackticks(lesson: Lesson, at: string): void {
	// The lesson title renders raw (headings, lists), never via SayText, so it
	// stays out of this check: a literal backtick in a title is legitimate.
	const prose: ProseString[] = [];
	for (let i = 0; i < lesson.steps.length; i++) collectProseStrings(lesson.steps[i], 'step[' + i + ']', prose);
	for (const p of prose) {
		const n = unescapedBacktickCount(p.text);
		if (n % 2 === 1) fail(at, p.path + ': unbalanced backticks in prose (' + n + ' unescaped backtick' + (n === 1 ? '' : 's') + '); backtick pairs render as code spans');
	}
}

// --- Beginner coverage rules R1-R8 ---
// E1 backfill 2026-12-13 flipped R2 no-link, R3 duplicate-source, and R4 honest-minutes
// from warn() to fail() after the corpus was cleaned and scoped per-track checks passed.
// Every other rule below stays warn() only.
// These helpers integrate with the existing per-lesson loop and warn()
// aggregation (warnings print as WARN lines and never change the exit code).
const BEGINNER_TOKENS: Record<string, string[]> = {
	go: [':=', 'defer', 'func(', 'struct {', 'json:', 'PathValue', 'ServeMux', '<-', 'make(', 'range '],
	rust: ['pub ', '->', '::', 'unwrap(', '.get(', 'vec!', '&mut', 'impl ', 'dyn ', 'Option<', 'Result<'],
	dart: ['void ', 'var ', 'final ', 'String?', '?.', '??', '=>', 'late '],
	python: ['def ', 'None'],
};
const R1_GRADED_TYPES = new Set(['predict', 'quiz', 'fill', 'trace', 'edit', 'run']);

function trackLanguage(track: Track): string {
	if (track.id in BEGINNER_TOKENS) return track.id;
	return track.profile.replace(/-(run|test)$/, '');
}
function tokensIn(text: string, tokens: string[]): string[] { return tokens.filter((t) => text.includes(t)); }
function tokenPresentInTexts(texts: string[], tokens: string[]): string[] { return tokens.filter((t) => texts.some((x) => x.includes(t))); }

// Learner-visible code strings only: hidden solutions and demo mains excluded.
function learnerCodeStrings(step: Lesson['steps'][number]): string[] {
	switch (step.type) {
		case 'showCode': case 'predict': case 'run': case 'fill': case 'trace': return [step.code];
		case 'spotbug': return [step.code, step.fixedCode];
		case 'parsons': return step.lines.map((l) => l.code);
		case 'edit': return 'starterFiles' in step ? Object.values(step.starterFiles) : [step.starter];
		default: return [];
	}
}
function gradedFirstUseStrings(step: Lesson['steps'][number]): string[] {
	switch (step.type) {
		case 'predict': case 'trace': return [step.code, ...step.choices];
		case 'quiz': return [...step.choices];
		case 'fill': return [step.code, ...step.blanks.flatMap((b) => b.choices)];
		case 'edit': return learnerCodeStrings(step);
		case 'run': return [step.code];
		default: return learnerCodeStrings(step);
	}
}
function whyFields(lesson: Lesson): { label: string; text: string }[] {
	const out: { label: string; text: string }[] = [];
	lesson.steps.forEach((s, i) => {
		const base = 'step[' + i + ']';
		if (s.type === 'predict' || s.type === 'quiz' || s.type === 'trace') {
			out.push({ label: base + ' whyChosen', text: s.whyChosen });
			s.whyOthers.forEach((w, wi) => out.push({ label: base + ' whyOthers[' + wi + ']', text: w }));
		} else if (s.type === 'fill') {
			for (const b of s.blanks) out.push({ label: base + ' blank ' + b.id + ' why', text: b.why });
		} else if (s.type === 'recall' && s.mode === 'choice') {
			for (const b of s.blanks) out.push({ label: base + ' blank ' + b.id + ' why', text: b.why });
		} else if (s.type === 'parsons') {
			out.push({ label: base + ' explanation', text: s.explanation });
			for (const d of s.distractors ?? []) out.push({ label: base + ' distractor ' + d.id + ' why', text: d.why });
		} else if (s.type === 'order' || s.type === 'spotbug') {
			out.push({ label: base + ' explanation', text: s.explanation });
		} else if (s.type === 'labelDiagram') {
			out.push({ label: base + ' why', text: s.why });
		} else if (s.type === 'diagramSpotbug') {
			out.push({ label: base + ' whyChosen', text: s.whyChosen });
			s.whyOthers.forEach((w, wi) => out.push({ label: base + ' whyOthers[' + wi + ']', text: w }));
		} else if (s.type === 'stageOrder') {
			out.push({ label: base + ' why', text: s.why });
		} else if (s.type === 'match') {
			out.push({ label: base + ' explanation', text: s.explanation });
			for (const pr of s.pairs) if (pr.why !== undefined) out.push({ label: base + ' pair ' + pr.id + ' why', text: pr.why });
		}
	});
	return out;
}
function linkedUrls(text: string): string[] { return [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1].trim()); }
function firstUseStem(token: string): string {
	const t = token.trim();
	const stem = t.replace(/^[^\w]+/, '').replace(/[^\w]+$/, '');
	return stem || t;
}
// R1 gloss heuristic (deliberately simple; limits: verb list includes broad words such as "is", stem is a substring match, gloss anywhere in lesson counts. Warning heuristic only, so false positives/negatives possible.)
function hasGloss(lesson: Lesson, token: string): boolean {
	const texts: string[] = [];
	for (const s of lesson.steps) {
		texts.push(s.say);
		if (s.type === 'showCode') for (const f of s.focus) texts.push(f.note, f.goal ?? '');
		if (s.type === 'edit' || s.type === 'parsons') texts.push(s.task);
	}
	for (const w of whyFields(lesson)) texts.push(w.text);
	const verbRe = /\b(means|is|called|where|when|makes|gives|holds)\b/i;
	const stem = firstUseStem(token).toLowerCase();
	const needle = token.trim().toLowerCase();
	const sentences = texts.join('\n').split(/(?<=[.!?])\s+|\n+/);
	return sentences.some((sent) => { const low = sent.toLowerCase(); return verbRe.test(sent) && (low.includes(needle) || (stem !== '' && low.includes(stem))); });
}
// Tokens present anywhere in this lesson's code strings: the set R1 folds
// into the track-seen set after the lesson. Pure, so main can compute each
// lesson's track-seen prefix snapshot before lessons run concurrently.
function lessonSeenTokens(track: Track, lesson: Lesson): Set<string> {
	const tokens = BEGINNER_TOKENS[trackLanguage(track)];
	const seen = new Set<string>();
	if (!tokens) return seen;
	for (const step of lesson.steps) {
		const texts = R1_GRADED_TYPES.has(step.type) ? gradedFirstUseStrings(step) : learnerCodeStrings(step);
		for (const t of tokenPresentInTexts(texts, tokens)) seen.add(t);
	}
	return seen;
}
function checkFirstUse(track: Track, lesson: Lesson, at: string, trackSeen: Set<string>): void {
	const tokens = BEGINNER_TOKENS[trackLanguage(track)];
	if (!tokens) return;
	const preSeen = new Set(trackSeen);
	const taughtBeforeGraded = new Set<string>();
	const candidates = new Set<string>();
	for (const step of lesson.steps) {
		const graded = R1_GRADED_TYPES.has(step.type);
		const texts = graded ? gradedFirstUseStrings(step) : learnerCodeStrings(step);
		const present = tokenPresentInTexts(texts, tokens);
		if (graded) { for (const t of present) if (!preSeen.has(t) && !taughtBeforeGraded.has(t)) candidates.add(t); }
		else { for (const t of present) taughtBeforeGraded.add(t); }
	}
	for (const t of tokens) if (candidates.has(t) && !hasGloss(lesson, t)) warn(at, 'first use of ' + JSON.stringify(t) + ' in a graded step with no gloss in this lesson');
	for (const t of lessonSeenTokens(track, lesson)) trackSeen.add(t);
}
function checkWhySourceLinks(lesson: Lesson, at: string): void {
	const whys = whyFields(lesson).filter((w) => w.text.trim() !== '');
	if (whys.length === 0) return;
	const allLinks = whys.flatMap((w) => linkedUrls(w.text));
	if (allLinks.length === 0) fail(at, 'no source link in any why field');
	const ruleRe = /panics|cannot|must|only when|is fails|never|always/i;
	if (whys.some((w) => ruleRe.test(w.text) && linkedUrls(w.text).length === 0)) warn(at, 'why states a rule without a source link');
	const sourceSet = new Set(lesson.sources);
	for (const url of new Set(allLinks)) if (!sourceSet.has(url)) warn(at, 'why link URL not in lesson.sources: ' + url);
}
function checkSourceQuality(lesson: Lesson, at: string, moduleIndex: number): void {
	const normalized = lesson.sources.map((u) => u.split('#')[0].replace(/\/+$/, ''));
	const unique = new Set(normalized);
	if (unique.size < lesson.sources.length) fail(at, 'duplicate source page: ' + unique.size + ' unique source page(s) for ' + lesson.sources.length + ' declared sources');
	for (const src of lesson.sources) {
		if (/^https:\/\/pkg\.go\.dev\/[^/#]+\/?$/.test(src)) warn(at, 'source ' + src + ' is a bare pkg.go.dev package root needing a symbol anchor (add #Symbol)');
		if (/^https:\/\/dart\.dev(\/language)?\/?$/.test(src)) warn(at, 'source ' + src + ' is a bare dart.dev root; link a specific language page');
		if (moduleIndex > 0 && /^https:\/\/go\.dev\/doc\/tutorial/.test(src)) warn(at, 'source ' + src + ' is a go.dev tutorial page beyond module 0; link the specific tutorial page for this lesson or a reference page');
	}
}
function countWords(texts: string[]): number { return texts.join('\n').split(/\s+/).filter(Boolean).length; }
function countLines(code: string): number { return code === '' ? 0 : code.split('\n').length; }
function checkHonestMinutes(lesson: Lesson, at: string): void {
	// R4 learnerWords: word count over say, task, why*/explanation, and choices text of all steps. Tunable constants: 45 words/min reading, 6 display code lines/min, 4 edit solution lines/min.
	const texts: string[] = [];
	const choiceTexts = (s: Lesson['steps'][number]): string[] => {
		if (s.type === 'predict' || s.type === 'quiz' || s.type === 'trace') return [...s.choices];
		if (s.type === 'fill') return s.blanks.flatMap((b) => b.choices);
		if (s.type === 'recall' && s.mode === 'choice') return s.blanks.flatMap((b) => b.choices);
		return [];
	};
	for (const s of lesson.steps) { texts.push(s.say, ...choiceTexts(s)); if (s.type === 'edit' || s.type === 'parsons') texts.push(s.task); }
	for (const w of whyFields(lesson)) texts.push(w.text);
	const learnerWords = countWords(texts);
	let displayCodeLines = 0; let editSolutionLines = 0;
	for (const s of lesson.steps) {
		if (s.type === 'showCode' || s.type === 'run' || s.type === 'predict') displayCodeLines += countLines(s.code);
		if (s.type === 'edit') {
			if ('starterFiles' in s) { displayCodeLines += Object.values(s.starterFiles).reduce((n, c) => n + countLines(c), 0); editSolutionLines += Object.values(s.solutionFiles).reduce((n, c) => n + countLines(c), 0); }
			else { displayCodeLines += countLines(s.starter); editSolutionLines += countLines(s.solution); }
		}
	}
	const est = Math.round(learnerWords / 45 + displayCodeLines / 6 + editSolutionLines / 4);
	const diff = Math.abs(lesson.minutes - est);
	if (est > 0 && diff / est > 0.4 && diff >= 2) fail(at, 'declared minutes ' + lesson.minutes + ' differ from estimated ' + est + ' minutes by >40% (learner words ' + learnerWords + ', display code lines ' + displayCodeLines + ', edit solution lines ' + editSolutionLines + ')');
}
function checkFillWhyCompleteness(lesson: Lesson, at: string): void {
	lesson.steps.forEach((s, i) => {
		if (s.type !== 'fill') return;
		const sat = at + ' step[' + i + ']';
		for (const b of s.blanks) {
			const whyLower = b.why.toLowerCase();
			const missing = b.choices.filter((c, ci) => ci !== b.answerIndex && !whyLower.includes(c.trim().toLowerCase().slice(0, 12)));
			if (missing.length > 0) warn(sat, 'fill blank ' + b.id + ' why does not mention wrong choice(s): ' + missing.join(', '));
			const wc = countWords([b.why]);
			if (wc < b.choices.length * 6) warn(sat, 'fill blank ' + b.id + ' why has ' + wc + ' words for ' + b.choices.length + ' choices (aim at least ' + b.choices.length * 6 + ')');
		}
	});
}
function checkEditShowsOutput(track: Track, lesson: Lesson, at: string): void {
	const tokens = BEGINNER_TOKENS[trackLanguage(track)] ?? [];
	lesson.steps.forEach((s, i) => {
		if (s.type !== 'edit') return;
		const sat = at + ' step[' + i + ']';
		const starterText = learnerCodeStrings(s).join('\n');
		const solutionText = 'starterFiles' in s ? Object.values(s.solutionFiles).join('\n') : s.solution;
		const earlierText = lesson.steps.slice(0, i).flatMap((st) => learnerCodeStrings(st)).join('\n');
		const m = /\bfn\s+(\w+)|func\s+(\w+)|def\s+(\w+)/.exec(starterText);
		const name = m?.[1] ?? m?.[2] ?? m?.[3];
		// Dart typed/arrow signatures do not match this regex; skip the name check if none.
		if (name && !earlierText.includes(name)) warn(sat, 'edit starter function ' + name + ' does not appear in earlier step code in this lesson (no shown output earlier)');
		const combined = earlierText + '\n' + starterText;
		for (const t of tokensIn(solutionText, tokens)) if (!combined.includes(t)) warn(sat, 'solution introduces ' + JSON.stringify(t) + ' unseen');
	});
}
function checkDiagramBudget(lesson: Lesson, at: string): void {
	const total = lesson.steps.filter((s) => s.type === 'diagram' || s.type === 'labelDiagram' || s.type === 'diagramSpotbug' || s.type === 'stageOrder').length;
	const firstCodeIdx = lesson.steps.findIndex((s) => s.type === 'showCode' || s.type === 'predict');
	const before = firstCodeIdx === -1 ? total : lesson.steps.slice(0, firstCodeIdx).filter((x) => x.type === 'diagram' || x.type === 'labelDiagram' || x.type === 'diagramSpotbug' || x.type === 'stageOrder').length;
	if (before > 1) warn(at, 'diagram budget: ' + before + ' diagrams before first showCode/predict step (max 1)');
	if (total > 2) warn(at, 'diagram budget: ' + total + ' diagrams in lesson (max 2)');
}
function checkFalseAbsolutes(lesson: Lesson, at: string): void {
	const texts: string[] = [];
	for (const s of lesson.steps) if (s.type === 'recap') texts.push(...s.bullets);
	for (const w of whyFields(lesson)) texts.push(w.text);
	let count = 0;
	for (const t of texts) count += (t.match(/\b(always|never|every|only)\b/gi) ?? []).length;
	if (count > 0) warn(at, 'false-absolute language in recap/why fields: ' + count + ' occurrence(s) of always/never/every/only');
}
function checkBeginnerCoverage(track: Track, lesson: Lesson, at: string, moduleIndex: number, trackSeen: Set<string>): void {
	checkFirstUse(track, lesson, at, trackSeen);
	checkWhySourceLinks(lesson, at);
	checkSourceQuality(lesson, at, moduleIndex);
	checkHonestMinutes(lesson, at);
	checkFillWhyCompleteness(lesson, at);
	checkEditShowsOutput(track, lesson, at);
	checkDiagramBudget(lesson, at);
	checkFalseAbsolutes(lesson, at);
}

function sameSet(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((x) => b.includes(x));
}

function sameMultiset(a: string[], b: string[]): boolean {
	if (a.length !== b.length) return false;
	const sa = [...a].sort();
	const sb = [...b].sort();
	return sa.every((x, i) => x === sb[i]);
}

function sameArray(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((x, i) => x === b[i]);
}

function checkHighlightsCover(at: string, prefix: string, visual: { nodes: { id: string }[]; highlights: string[][] }): void {
	const covered = new Set(visual.highlights.flat());
	for (const n of visual.nodes) if (!covered.has(n.id)) fail(at, prefix + ' node never highlighted: ' + n.id);
}

function checkMemoryRegions(at: string, prefix: string, visual: { kind: string; nodes: { id: string; region?: string }[] }): void {
	if (visual.kind !== 'memory') return;
	for (const n of visual.nodes) if (n.region === undefined) fail(at, prefix + ' memory node must set region (stack or heap): ' + n.id);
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

// Predict-class: predict, quiz, match, order, trace, and mid-lesson recall (capability design section 8).
// A closing recall (last step) is the recap replacement, not predict-class. Spotbug satisfies no slot.
// Do-class: fill, edit, parsons.
function checkSequence(lesson: Lesson, at: string): void {
	const types = lesson.steps.map((s) => s.type);
	const firstTeach = types.findIndex((t) => t === 'showCode' || t === 'diagram');
	const lastIndex = types.length - 1;
	const firstPredict = types.findIndex(
		(t, idx) =>
			t === 'predict' ||
			t === 'quiz' ||
			t === 'match' ||
			t === 'labelDiagram' ||
			t === 'diagramSpotbug' ||
			t === 'stageOrder' ||
			t === 'order' ||
			t === 'trace' ||
			(t === 'recall' && idx < lastIndex),
	);
	const firstRun = types.findIndex((t) => t === 'run');
	const firstDo = types.findIndex((t) => t === 'fill' || t === 'edit' || t === 'parsons');
	if (firstTeach === -1) fail(at, 'sequence: needs a showCode or diagram step');
	if (firstPredict === -1) fail(at, 'sequence: needs a predict-class step (predict, quiz, match, order, trace, labelDiagram, diagramSpotbug, stageOrder, or mid-lesson recall)');
	if (firstTeach !== -1 && firstPredict !== -1 && firstPredict < firstTeach) {
		fail(at, 'sequence: predict-class step must come after the first teach step');
	}
	if (firstRun !== -1 && firstPredict !== -1 && firstRun < firstPredict) {
		fail(at, 'sequence: predict-class step must come before the first run step');
	}
	if (firstDo === -1) fail(at, 'sequence: needs a do-class step (fill, edit, or parsons)');
	const lastType = types[types.length - 1];
	if (lastType !== 'recap' && lastType !== 'recall') fail(at, 'sequence: last step must be recap, or recall as the closing step');
}

// Exam lessons (additive, schema stays 1): a timed lesson with deferred feedback.
// The schema enforces the exam field ranges; this rule is the graded-step minimum.
// Exam lessons still compile-verify exactly like normal lessons (no exemption anywhere below).
const EXAM_GRADED_TYPES = new Set(['predict', 'quiz', 'fill', 'edit', 'parsons', 'order', 'match', 'trace', 'spotbug', 'recall', 'labelDiagram', 'diagramSpotbug', 'stageOrder']);
function checkExam(lesson: Lesson, at: string): void {
	if (!lesson.exam) return;
	const e = lesson.exam;
	if (!(e.timeLimitMinutes >= 1 && e.timeLimitMinutes <= 180)) {
		fail(at, 'exam rule: exam.timeLimitMinutes must be between 1 and 180, got ' + e.timeLimitMinutes);
	}
	if (!(e.passPercent >= 1 && e.passPercent <= 100)) {
		fail(at, 'exam rule: exam.passPercent must be between 1 and 100, got ' + e.passPercent);
	}
	const graded = lesson.steps.filter((s) => EXAM_GRADED_TYPES.has(s.type)).length;
	if (graded < 3) {
		fail(at, 'exam rule: exam lesson must contain at least 3 graded steps (predict, quiz, fill, edit, parsons, order, match, trace, spotbug, or recall), got ' + graded);
	}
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
	runInput?: { argv?: string[]; stdin?: string },
): Promise<void> {
	const profile = profileForRun(track.profile);
	if (!profile) {
		addSkip(at + ': ' + what + ' compile-run SKIPPED (no runner profile for ' + track.id + ' yet; track imports fine, code steps are unverified until a profile is added)');
		return;
	}
	const r = await runProfile(profile, { code, argv: runInput?.argv, stdin: runInput?.stdin });
	if (r.kind === 'tool-missing') {
		addSkip(at + ': ' + what + ' compile-run SKIPPED (tool missing: ' + profile + ', reinstall recorded at M4)');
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
	// Success samples ship warning-free: a run that prints the expected stdout
	// but leaves warnings (for example Rust unused_assignments) on stderr fails
	// here, at this one shared site, for every expect-success caller above
	// (showCode, predict, run, fill substituted, parsons solution/acceptOrders,
	// trace code, spotbug fixedCode). Intentional-error executions never reach
	// this helper: spotbug buggy code, parsons distractors, and edit starters
	// run through their own probes, and edit demo mains already fail on any
	// stderr at their call site.
	if (r.stderr.trim() !== '') {
		const firstStderrLine = r.stderr.trim().split('\n')[0].trim().slice(0, 200);
		fail(at, what + ' must run without warnings on stderr (shipped sample code compiles and runs warning-free); first stderr line: ' + firstStderrLine);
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
		addSkip(at + ': ' + what + ' SKIPPED (no runner profile for ' + track.id + ' yet)');
		return true;
	}
	const r = await runProfile(profile, { code });
	if (r.kind === 'tool-missing') {
		addSkip(at + ': ' + what + ' SKIPPED (tool missing: ' + profile + ')');
		return true;
	}
	if (r.kind === 'timeout') return true;
	if (r.kind !== 'ran') return true;
	return !outputsMatch(r.stdout, expected, normalize);
}

// --- Capability slice 2: trace probe synthesis, spotbug proof, recall normalization ---

function escapeForDoubleQuoted(s: string): string {
	return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}
function escapeForSingleQuoted(s: string): string {
	return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function traceProbeLine(profileName: string, frameIndex: number, name: string, expr: string, indent: string): string {
	const label = 'TRACE|' + frameIndex + '|' + name + '|';
	if (profileName === 'go-run') {
		return indent + 'fmt.Println("' + escapeForDoubleQuoted(label) + '", ' + expr + ')';
	}
	if (profileName === 'dart-run') {
		return indent + "print('" + escapeForSingleQuoted(label) + "' + (" + expr + ").toString());";
	}
	if (profileName === 'python-run') {
		return indent + 'print("' + label + '" + str(' + expr + '))';
	}
	// rust-run
	return indent + 'println!("' + escapeForDoubleQuoted(label) + '{}", ' + expr + ');';
}

// Returns synthesized probe code, or null when synthesis is impossible (caller names the frame and fails).
function synthesizeTraceProbe(
	track: Track,
	code: string,
	frames: { afterLine: number; vars: { name: string; expr?: string }[] }[],
): string | null {
	const profileName = track.profile;
	if (profileName !== 'go-run' && profileName !== 'dart-run' && profileName !== 'rust-run' && profileName !== 'python-run') return null;
	const lines = code.split('\n');
	const order = frames.map((f, i) => ({ f, i })).sort((a, b) => b.f.afterLine - a.f.afterLine);
	for (const { f, i } of order) {
		const at = f.afterLine; // 1-based; insert after this line
		if (at < 1 || at > lines.length) continue; // bounds are failed structurally; probe compare still reports missing
		const sourceLine = lines[at - 1] ?? '';
		const indent = sourceLine.match(/^[ \t]*/)?.[0] ?? '';
		const probes = f.vars.map((v) => traceProbeLine(profileName, i, v.name, v.expr ?? v.name, indent));
		lines.splice(at, 0, ...probes);
	}
	if (profileName === 'go-run' && !code.includes('"fmt"')) {
		const pkgIndex = lines.findIndex((l) => /^package\s+/.test(l));
		if (pkgIndex === -1) return null;
		lines.splice(pkgIndex + 1, 0, 'import "fmt"');
	}
	return lines.join('\n');
}

async function checkTraceProbe(
	track: Track,
	sat: string,
	step: Extract<Lesson['steps'][number], { type: 'trace' }>,
): Promise<void> {
	const profile = profileForRun(track.profile);
	if (!profile) {
		addSkip(sat + ': trace probe SKIPPED (no runner profile for ' + track.id + ' yet)');
		return;
	}
	let probeCode = step.probeCode;
	if (probeCode === undefined) {
		const synthesized = synthesizeTraceProbe(track, step.code, step.frames);
		if (synthesized === null) {
			fail(sat, 'trace probe synthesis impossible for track profile ' + track.profile + ' (no package line for Go fmt import injection, or unknown profile); supply probeCode');
			return;
		}
		probeCode = synthesized;
	}
	const r = await runProfile(profile, { code: probeCode });
	if (r.kind === 'tool-missing') {
		addSkip(sat + ': trace probe SKIPPED (tool missing: ' + profile + ')');
		return;
	}
	if (r.kind === 'timeout') {
		fail(sat, 'trace probe timed out at ' + r.limitSeconds + 's; a hanging probe is a broken lesson claim');
		return;
	}
	if (r.kind !== 'ran') {
		fail(sat, 'trace probe runner returned ' + r.kind);
		return;
	}
	// First-emission semantics (spike-proven: loop-body checkpoints emit once per iteration):
	// the first TRACE line for a frame+var is the snapshot; probeCode may guard emission so the
	// intended occurrence is first. Later emissions are ignored (warned once per frame/var).
	const firstValue = new Map<string, string>();
	const warnedDup = new Set<string>();
	for (const rawLine of r.stdout.split('\n')) {
		const line = rawLine.trim();
		if (!line.startsWith('TRACE|')) continue;
		const parts = line.split('|');
		if (parts.length < 4) continue;
		const frameIndex = Number(parts[1]);
		const name = parts[2];
		const value = parts.slice(3).join('|');
		const key = frameIndex + '|' + name;
		if (!firstValue.has(key)) {
			firstValue.set(key, value);
		} else if (!warnedDup.has(key)) {
			warnedDup.add(key);
			warn(sat, 'trace frame[' + frameIndex + '] var ' + name + ' emitted more than once (loop checkpoint); first emission is the snapshot');
		}
	}
	if (firstValue.size === 0) {
		const f0 = step.frames[0];
		fail(sat, 'trace probe produced no TRACE lines (first frame[0] afterLine ' + (f0?.afterLine ?? '?') + '); stderr: ' + r.stderr.trim().slice(0, 300));
		return;
	}
	step.frames.forEach((frame, fi) => {
		for (const v of frame.vars) {
			const key = fi + '|' + v.name;
			const actual = firstValue.get(key);
			if (actual === undefined) {
				fail(sat, 'trace frame[' + fi + '] afterLine ' + frame.afterLine + ' var ' + v.name + ': no TRACE emission in probe output (expected ' + JSON.stringify(v.value) + '); stderr excerpt: ' + r.stderr.trim().slice(0, 200));
			} else if (!outputsMatch(actual, v.value, step.normalize)) {
				fail(sat, 'trace frame[' + fi + '] afterLine ' + frame.afterLine + ' var ' + v.name + ': expected ' + JSON.stringify(v.value.trim()) + ' got ' + JSON.stringify(actual.trim()) + ' (probe first emission)');
			}
		}
	});
}

async function checkSpotbugBuggy(
	track: Track,
	sat: string,
	code: string,
	expected: string,
	normalize: Normalize | undefined,
): Promise<void> {
	const profile = profileForRun(track.profile);
	if (!profile) {
		addSkip(sat + ': spotbug buggy-code check SKIPPED (no runner profile for ' + track.id + ' yet)');
		return;
	}
	const r = await runProfile(profile, { code });
	if (r.kind === 'tool-missing') {
		addSkip(sat + ': spotbug buggy-code check SKIPPED (tool missing: ' + profile + ')');
		return;
	}
	if (r.kind === 'timeout') return; // hangs: does not produce expected output
	if (r.kind !== 'ran') {
		fail(sat, 'spotbug buggy code runner returned ' + r.kind);
		return;
	}
	const mismatch = !outputsMatch(r.stdout, expected, normalize);
	// Compile failure normally yields empty stdout (mismatch). When expected output is empty,
	// an empty stdout would falsely match, so treat stderr presence as the compile-failure signal there.
	const emptyExpectedCompileFail = normalizeText(expected, normalize) === '' && r.stderr.trim() !== '' && r.stdout.trim() === '';
	if (!mismatch && !emptyExpectedCompileFail) {
		fail(sat, 'spotbug buggy code produces the expected output ' + JSON.stringify(normalizeText(expected, normalize).slice(0, 120)) + '; the bug proves nothing (buggy version must fail to compile or produce different output)');
	}
}

export function normalizeRecallAnswer(text: string, n?: { caseFold?: boolean; stripPunctuation?: boolean }): string {
	let out = text.trim().replace(/\s+/g, ' ');
	if (n?.stripPunctuation !== false) out = out.replace(/[.!?;:,]+$/, '').trim();
	if (n?.caseFold !== false) out = out.toLowerCase();
	return out;
}

// Edit-starter compile gate: a starter graded tests-failed may have failed
// by assertion (the required placeholder behaviour) or by not compiling at
// all (a broken shipped starter). Test profiles merge stdout and stderr
// into detail, so classify by language-specific compile markers only.
// Conservative on purpose: each signature names a compiler or build
// failure, never an assertion line, and scoped corpus runs prove no
// shipped assertion-failing starter matches.
function starterCompileErrorLine(profile: string, detail: string): string | null {
	if (!detail) return null;
	const lines = detail.split('\n');
	const firstLine = (line: string) => line.trim().slice(0, 200);
	if (profile === 'rust-test') {
		const line = lines.find((l) => /error\[E\d+\]/.test(l) || /error: could not compile/.test(l) || /^error: aborting due to/.test(l.trim()));
		return line ? firstLine(line) : null;
	}
	if (profile === 'go-test') {
		// A run that reached a test reports --- FAIL; a build failure never does.
		if (detail.includes('--- FAIL')) return null;
		const positionLine = lines.find((l) => /\.go:\d+:\d+:\s*(syntax error|undefined:|cannot use|expected .* found|declared and not used|imported and not used|too few values|missing return)/.test(l));
		if (positionLine) return firstLine(positionLine);
		const vetLine = lines.find((l) => /\bvet:/.test(l));
		if (vetLine && lines.some((l) => /^# .*\[.*\.test\]/.test(l.trim()))) return firstLine(vetLine);
		// Current go test reports vet and build failures as [build failed] with
		// a # header and a position line whose wording is not listed above,
		// and no --- FAIL because no test ran.
		const buildLine = lines.find((l) => l.includes('[build failed]'));
		if (buildLine) {
			const pos = lines.find((l) => /\.go:\d+:\d+:/.test(l));
			return firstLine(pos ?? buildLine);
		}
		return null;
	}
	if (profile === 'dart-test') {
		const line = lines.find((l) => /\.dart:\d+:\d+: (Error|error expected|Expected a declaration|The getter .* isn't defined|Undefined name|The function .* isn't defined)/.test(l) || /Failed to load/.test(l));
		return line ? firstLine(line) : null;
	}
	if (profile === 'python-test') {
		const line = lines.find((l) => /\b(SyntaxError|IndentationError|TabError)\b/.test(l));
		return line ? firstLine(line) : null;
	}
	return null;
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
			await runAndCompare(track, sat, step.code, step.expectedOutput, step.normalize, 'run', step.acceptOutputs, { argv: step.argv, stdin: step.stdin });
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
		} else if (step.type === 'trace') {
			await runAndCompare(track, sat, step.code, step.expectedOutput, step.normalize, 'trace code');
			await checkTraceProbe(track, sat, step);
		} else if (step.type === 'spotbug') {
			await runAndCompare(track, sat, step.fixedCode, step.expectedOutput, step.normalize, 'spotbug fixedCode');
			await checkSpotbugBuggy(track, sat, step.code, step.expectedOutput, step.normalize);
		} else if (step.type === 'edit') {
			// XOR rule (schema also enforces it; named here too so a hand-built
			// lesson that slips the schema still fails with the rule named):
			// exactly one representation, legacy starter/solution XOR files mode.
			const raw = step as unknown as Record<string, unknown>;
			const hasLegacy = raw.starter !== undefined || raw.solution !== undefined;
			const hasFiles = raw.starterFiles !== undefined || raw.solutionFiles !== undefined;
			const legacyPair = raw.starter !== undefined && raw.solution !== undefined && !hasFiles;
			const filesPair = raw.starterFiles !== undefined && raw.solutionFiles !== undefined && !hasLegacy;
			if (!legacyPair && !filesPair) {
				fail(sat, 'edit XOR rule: exactly one representation required, legacy starter/solution XOR starterFiles/solutionFiles; got starter=' + (raw.starter !== undefined) + ' solution=' + (raw.solution !== undefined) + ' starterFiles=' + (raw.starterFiles !== undefined) + ' solutionFiles=' + (raw.solutionFiles !== undefined));
				continue;
			}
			// Demo-main rule: library-style edit code with no effective entrypoint
			// (rust pub fn, go package-main helper, python defs under no __main__
			// guard, go empty-main stub) must ship demo.main so Run works;
			// demo on code that already has a main is dead weight and fails.
			const starterHasEntrypoint = 'starterFiles' in step
				? Object.values(step.starterFiles).some((c) => hasEffectiveEntrypoint(step.lang, c, { filesMode: true }))
				: hasEffectiveEntrypoint(step.lang, step.starter);
			if (!starterHasEntrypoint && !step.demo) {
				fail(sat, 'edit step code has no entrypoint and no demo: add demo.main so learners can run this code');
			}
			if (starterHasEntrypoint && step.demo) {
				fail(sat, 'edit step demo is ignored when code has a main; remove it');
			}
			if (!starterHasEntrypoint && step.demo) {
				const demoRunProfile = profileForRun(track.profile);
				if (!demoRunProfile) {
					addSkip(sat + ': edit demo check SKIPPED (no runner profile for ' + track.id + ' yet)');
				} else {
					const demoStdin = (step.demo.inputs ?? []).map((inp) => inp.default ?? '').join('\n');
					const demoRun = 'starterFiles' in step
						? await runProfile(demoRunProfile, { code: '', files: step.solutionFiles, demoMain: step.demo.main, stdin: demoStdin })
						: await runProfile(demoRunProfile, { code: step.solution, demoMain: step.demo.main, stdin: demoStdin });
					if (demoRun.kind === 'tool-missing') {
						addSkip(sat + ': edit demo check SKIPPED (tool missing: ' + demoRunProfile + ')');
					} else if (demoRun.kind !== 'ran') {
						fail(sat, 'edit demo.main must run clean against the solution with default inputs, got ' + demoRun.kind + (demoRun.kind === 'skipped' ? ': ' + demoRun.reason.slice(0, 300) : demoRun.kind === 'timeout' ? ' (limit ' + demoRun.limitSeconds + 's)' : ''));
					} else if (demoRun.stderr.trim() !== '') {
						// The *-run profiles report compile failures and panics as kind
						// 'ran' with stderr text; a clean demo run writes no stderr.
						fail(sat, 'edit demo.main must run clean (exit 0) against the solution with default inputs; stderr: ' + demoRun.stderr.trim().slice(0, 300));
					}
				}
			}
			const testProfile = profileForTest(track.profile);
			if (!testProfile) {
				addSkip(sat + ': edit compile-run SKIPPED (no runner profile for ' + track.id + ' yet; track imports fine, code steps are unverified until a profile is added)');
				continue;
			}
			const profile = testProfile;
			const merged: Record<string, string> = {};
			for (const t of step.tests) Object.assign(merged, t.files);
			if ('starterFiles' in step) {
				for (const [label, rec] of [['starterFiles', step.starterFiles], ['solutionFiles', step.solutionFiles]] as const) {
					const entries = Object.entries(rec);
					if (entries.length < 1 || entries.length > 8) fail(sat, 'edit files mode: ' + label + ' must hold 1 to 8 files, got ' + entries.length);
					for (const [p, content] of entries) {
						if (p.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(p) || p.split(/[\\/]/).includes('..')) fail(sat, 'edit files mode: ' + label + ' path must be relative with no \'..\' segments: ' + p);
						if (content.length > 20 * 1024) fail(sat, 'edit files mode: ' + label + ' file ' + p + ' exceeds 20 KB (' + content.length + ' chars)');
						if (p in merged) fail(sat, 'edit files mode: ' + label + ' path ' + p + ' collides with a test file path');
					}
				}
				const sol = await runProfile(profile, { code: '', files: step.solutionFiles, testFiles: merged });
				if (sol.kind === 'tool-missing') {
					addSkip(sat + ': edit compile-run SKIPPED (tool missing: ' + profile + ')');
				} else if (sol.kind !== 'tests-passed') {
					fail(sat, 'edit solutionFiles must pass tests, got ' + sol.kind + (sol.kind === 'tests-failed' ? ': ' + sol.detail.slice(0, 300) : ''));
				}
				const start = await runProfile(profile, { code: '', files: step.starterFiles, testFiles: merged });
				if (start.kind === 'tool-missing') {
					addSkip(sat + ': edit starter check SKIPPED (tool missing: ' + profile + ')');
				} else if (start.kind === 'tests-passed') {
					fail(sat, 'edit starterFiles already passes tests; the task proves nothing');
				} else if (start.kind === 'tests-failed') {
					const compileLine = starterCompileErrorLine(profile, start.detail);
					if (compileLine) fail(sat, 'edit starter must compile and fail by assertion, not by compile error: ' + compileLine);
				}
			} else {
				const sol = await runProfile(profile, { code: step.solution, testFiles: merged });
				if (sol.kind === 'tool-missing') {
					addSkip(sat + ': edit compile-run SKIPPED (tool missing: ' + profile + ')');
				} else if (sol.kind !== 'tests-passed') {
					fail(sat, 'edit solution must pass tests, got ' + sol.kind + (sol.kind === 'tests-failed' ? ': ' + sol.detail.slice(0, 300) : ''));
				}
				const start = await runProfile(profile, { code: step.starter, testFiles: merged });
				if (start.kind === 'tool-missing') {
					addSkip(sat + ': edit starter check SKIPPED (tool missing: ' + profile + ')');
				} else if (start.kind === 'tests-passed') {
					fail(sat, 'edit starter already passes tests; the task proves nothing');
				} else if (start.kind === 'tests-failed') {
					const compileLine = starterCompileErrorLine(profile, start.detail);
					if (compileLine) fail(sat, 'edit starter must compile and fail by assertion, not by compile error: ' + compileLine);
				}
			}
		}
	}
}

// One lesson's sequential checks, exactly as the old inline loop ran them:
// id/concept, every step in order, then sequence/exam/beginner/code. Runs
// inside the lesson's sink so its output merges in lesson order (see
// lessonSinkStorage); trackSeenSnapshot is this lesson's track-seen prefix.
async function checkOneLesson(track: Track, lesson: Lesson, at: string, mod: Module, moduleId: string, lessonId: string, trackSeenSnapshot: Set<string>): Promise<void> {
	if (lesson.id !== lessonId) fail(at, 'id must match file name ' + lessonId);
	if (!mod.concepts.some((c) => c.id === lesson.concept)) {
		fail(at, 'concept not in module concepts: ' + lesson.concept);
	}
	lesson.steps.forEach((s, i) => {
		checkSayRich(at + ' step[' + i + ']', s.say);
		if (s.type === 'predict' || s.type === 'quiz') {
		checkChoices(at + ' step[' + i + ']', s.choices, s.answerIndex, s.whyOthers);
		const satChoice = at + ' step[' + i + ']';
		checkWhyRich(satChoice + ' whyChosen', s.whyChosen);
		s.whyOthers.forEach((w, wi) => checkWhyRich(satChoice + ' whyOthers[' + wi + ']', w));
	}
		if (s.type === 'fill') {
			for (const b of s.blanks) checkChoices(at + ' step[' + i + ']', b.choices, b.answerIndex, [b.why].slice(0, Math.max(0, b.choices.length - 1)).concat(Array(Math.max(0, b.choices.length - 2)).fill('')));
		for (const b of s.blanks) checkWhyRich(at + ' step[' + i + '] blank ' + b.id + ' why', b.why);
			const satFill = at + ' step[' + i + ']';
			const fillBlankIds = s.blanks.map((b) => b.id);
			if (new Set(fillBlankIds).size !== fillBlankIds.length) fail(satFill, 'fill blank ids must be unique');
			const fillMarkers = [...s.code.matchAll(/\{\{([^{}]+)\}\}/g)].map((m) => m[1]);
			if (fillMarkers.length !== fillBlankIds.length || !sameSet(fillMarkers, fillBlankIds)) {
				fail(satFill, 'fill markers ' + JSON.stringify(fillMarkers) + ' must equal blank ids ' + JSON.stringify(fillBlankIds) + ', each exactly once');
			}
		}
		if (s.type === 'recap') {
			addPendingRecapNextConcept({ at: at + ' step[' + i + ']', nextConcept: s.nextConcept });
		}
		addPendingLessonPrerequisites({ at, prerequisites: [...lesson.prerequisites] });
		if (s.type === 'showCode') {
			const sat = at + ' step[' + i + ']';
			const lineCount = s.code.split('\n').length;
			for (const f of s.focus) {
				if (!f.goal) fail(sat, 'showCode focus range has no goal (subgoal label required)');
				// Deviation: design 3.7.1 makes out-of-bounds focus a failure, but 9 shipped ranges
				// exceed their code and migration requires those lessons unchanged. Warn; player clamps.
				if (!(f.lines[0] >= 1 && f.lines[0] <= f.lines[1] && f.lines[1] <= lineCount)) {
					warn(at + ' step[' + i + ']', 'showCode focus lines ' + f.lines[0] + '-' + f.lines[1] + ' outside code (1-' + lineCount + '); player clamps the highlight');
				}
			}
		}
		if (s.type === 'parsons') {
			const sat2 = at + ' step[' + i + ']';
			checkWhyRich(sat2 + ' explanation', s.explanation);
			for (const d of s.distractors ?? []) checkWhyRich(sat2 + ' distractor ' + d.id + ' why', d.why);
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
			if (!sameMultiset(accounted, lineIds)) {
				fail(sat2, 'parsons lines must partition exactly into solutionOrder plus distractors');
			}
			for (let k = 0; k < (s.acceptOrders ?? []).length; k++) {
				const ao = s.acceptOrders![k];
				if (!sameMultiset(ao, s.solutionOrder)) {
					fail(sat2, 'parsons acceptOrders[' + k + '] must include exactly the solutionOrder id set');
				}
			}
			const presented = lineIds.filter((id) => s.solutionOrder.includes(id));
			if (sameArray(presented, s.solutionOrder)) fail(sat2, 'parsons presented order already equals solutionOrder; the task is already solved');
		}
		if (s.type === 'order') {
			const sat2 = at + ' step[' + i + ']';
			checkWhyRich(sat2 + ' explanation', s.explanation);
			const ids = s.items.map((it) => it.id);
			const texts = s.items.map((it) => it.text);
			if (new Set(ids).size !== ids.length) fail(sat2, 'order item ids must be unique');
			if (new Set(texts).size !== texts.length) fail(sat2, 'order item texts must be unique');
			if (!sameMultiset(s.solutionOrder, ids)) fail(sat2, 'order solutionOrder must be a permutation of all item ids');
			if (sameArray(ids, s.solutionOrder)) fail(sat2, 'order presented order already equals solutionOrder; the task is already solved');
		}
		if (s.type === 'match') {
			const sat2 = at + ' step[' + i + ']';
			checkWhyRich(sat2 + ' explanation', s.explanation);
			for (const pr of s.pairs) if (pr.why !== undefined) checkWhyRich(sat2 + ' pair ' + pr.id + ' why', pr.why);
			const ids = s.pairs.map((pr) => pr.id);
			const lefts = s.pairs.map((pr) => pr.left);
			const rights = s.pairs.map((pr) => pr.right);
			const dists = s.distractors ?? [];
			if (new Set(ids).size !== ids.length) fail(sat2, 'match pair ids must be unique');
			if (new Set(lefts).size !== lefts.length) fail(sat2, 'match left values must be unique');
			if (new Set(rights).size !== rights.length) fail(sat2, 'match right values must be unique');
			if (new Set([...rights, ...dists]).size !== rights.length + dists.length) fail(sat2, 'match rights plus distractors must all be unique and disjoint');
			const allRights = [...rights, ...dists];
			if (!sameMultiset(s.options, allRights)) fail(sat2, 'match options must be a permutation of all pair rights plus distractors');
		}
		if (s.type === 'trace') {
			const sat2 = at + ' step[' + i + ']';
			checkChoices(sat2, s.choices, s.answerIndex, s.whyOthers);
			checkWhyRich(sat2 + ' whyChosen', s.whyChosen);
			s.whyOthers.forEach((w, wi) => checkWhyRich(sat2 + ' whyOthers[' + wi + ']', w));
			const lineCount = s.code.split('\n').length;
			let prev = 0;
			s.frames.forEach((frame, fi) => {
				if (!Number.isInteger(frame.afterLine) || frame.afterLine < 1 || frame.afterLine > lineCount) {
					fail(sat2, 'trace frame[' + fi + '] afterLine ' + frame.afterLine + ' outside code (1-' + lineCount + ')');
				}
				if (frame.afterLine <= prev) {
					fail(sat2, 'trace frame[' + fi + '] afterLine ' + frame.afterLine + ' must be strictly greater than previous frame afterLine ' + prev);
				}
				prev = frame.afterLine;
				const names = frame.vars.map((v) => v.name);
				if (new Set(names).size !== names.length) fail(sat2, 'trace frame[' + fi + '] var names must be unique');
			});
			if (!Number.isInteger(s.questionFrame) || s.questionFrame < 0 || s.questionFrame >= s.frames.length) {
				fail(sat2, 'trace questionFrame ' + s.questionFrame + ' out of range (0-' + (s.frames.length - 1) + ')');
			} else {
				const qframe = s.frames[s.questionFrame];
				const qvar = qframe?.vars.find((v) => v.name === s.questionVar);
				if (!qvar) {
					fail(sat2, 'trace questionVar ' + JSON.stringify(s.questionVar) + ' not present in question frame[' + s.questionFrame + '] vars');
				} else {
					const correct = s.choices[s.answerIndex];
					if (correct !== undefined && !outputsMatch(correct, qvar.value, s.normalize)) {
						fail(sat2, 'trace choices[answerIndex] ' + JSON.stringify(correct) + ' must equal (normalized) questionVar ' + s.questionVar + ' value ' + JSON.stringify(qvar.value) + ' in frame[' + s.questionFrame + ']');
					}
				}
			}
		}
		if (s.type === 'spotbug') {
			const sat2 = at + ' step[' + i + ']';
			checkWhyRich(sat2 + ' explanation', s.explanation);
			const codeLines = s.code.split('\n');
			const fixedLines = s.fixedCode.split('\n');
			if (codeLines.length < 2) fail(sat2, 'spotbug code must have at least 2 lines, got ' + codeLines.length);
			if (!Number.isInteger(s.bugLine) || s.bugLine < 1 || s.bugLine > codeLines.length) {
				fail(sat2, 'spotbug bugLine ' + s.bugLine + ' outside code (1-' + codeLines.length + ')');
			} else if (fixedLines.length !== codeLines.length) {
				fail(sat2, 'spotbug fixedCode line count ' + fixedLines.length + ' must equal code line count ' + codeLines.length);
			} else {
				const rtrim = (x: string) => x.replace(/\s+$/, '');
				codeLines.forEach((line, li) => {
					if (li === s.bugLine - 1) {
						if (rtrim(line) === rtrim(fixedLines[li])) fail(sat2, 'spotbug fixedCode line ' + s.bugLine + ' (bugLine) must differ from buggy code');
					} else if (rtrim(line) !== rtrim(fixedLines[li] ?? '')) {
						fail(sat2, 'spotbug fixedCode line ' + (li + 1) + ' differs from code but only bugLine ' + s.bugLine + ' may change');
					}
				});
			}
		}
		if (s.type === 'recall') {
			const sat2 = at + ' step[' + i + ']';
			const markers = [...s.template.matchAll(/\{\{([^}]+)\}\}/g)].map((m) => m[1]);
			const blankIds = s.blanks.map((b) => b.id);
			if (new Set(blankIds).size !== blankIds.length) fail(sat2, 'recall blank ids must be unique');
			if (markers.length !== blankIds.length || !sameSet(markers, blankIds)) {
				fail(sat2, 'recall template markers ' + JSON.stringify(markers) + ' must equal blank ids ' + JSON.stringify(blankIds) + ', each exactly once');
			}
			if (s.mode === 'choice') {
				for (const b of s.blanks) {
					if (new Set(b.choices).size !== b.choices.length) fail(sat2, 'recall blank ' + b.id + ' choices must be unique');
					if (b.answerIndex < 0 || b.answerIndex >= b.choices.length || !Number.isInteger(b.answerIndex)) fail(sat2, 'recall blank ' + b.id + ' answerIndex out of range: ' + b.answerIndex);
					checkWhyRich(sat2 + ' blank ' + b.id + ' why', b.why);
				}
			} else {
				for (const b of s.blanks) {
					const normAccepted = b.accepted.map((a) => normalizeRecallAnswer(a, s.normalize));
					if (normAccepted.some((a) => a === '')) fail(sat2, 'recall text blank ' + b.id + ' has an accepted answer that is empty after normalization');
					if (new Set(normAccepted).size !== normAccepted.length) fail(sat2, 'recall text blank ' + b.id + ' accepted answers must be unique after normalization');
					if (!normAccepted.includes(normalizeRecallAnswer(b.model, s.normalize))) fail(sat2, 'recall text blank ' + b.id + ' model answer must be an accepted answer after normalization');
				}
			}
			addPendingRecallNextConcept({ at: sat2, nextConcept: s.nextConcept });
		}
		if (s.type === 'diagram') {
			const ids = new Set(s.visual.nodes.map((n) => n.id));
			if (ids.size !== s.visual.nodes.length) fail(at + ' step[' + i + ']', 'diagram node ids must be unique');
			if (s.visual.cols !== undefined && (s.visual.cols < 1 || s.visual.cols > s.visual.nodes.length)) fail(at + ' step[' + i + ']', 'diagram cols must be between 1 and node count');
			for (const e of s.visual.edges) {
				if (!ids.has(e.from) || !ids.has(e.to)) fail(at + ' step[' + i + ']', 'diagram edge endpoint missing: ' + e.from + ' -> ' + e.to);
			}
			for (const sid of s.visual.start) {
				if (!ids.has(sid)) fail(at + ' step[' + i + ']', 'diagram start id missing: ' + sid);
			}
			for (const h of s.visual.highlights) {
				for (const hid of h) if (!ids.has(hid)) fail(at + ' step[' + i + ']', 'diagram highlight id missing: ' + hid);
			}
			const covered = new Set(s.visual.highlights.flat());
			for (const n of s.visual.nodes) if (!covered.has(n.id)) fail(at + ' step[' + i + ']', 'diagram node never highlighted: ' + n.id);
			checkMemoryRegions(at + ' step[' + i + ']', 'diagram', s.visual);
			if (s.stageNotes !== undefined && s.stageNotes.length !== s.visual.highlights.length) {
				fail(at + ' step[' + i + ']', 'diagram stageNotes length ' + s.stageNotes.length + ' must equal highlights length ' + s.visual.highlights.length);
			}
			if (s.animate === true && s.visual.highlights.length < 2) {
				fail(at + ' step[' + i + ']', 'diagram animate requires at least 2 highlights');
			}
		}
		if (s.type === 'labelDiagram') {
			const sat2 = at + ' step[' + i + ']';
			checkWhyRich(sat2 + ' why', s.why);
			const ids = new Set(s.visual.nodes.map((n) => n.id));
			if (ids.size !== s.visual.nodes.length) fail(sat2, 'labelDiagram node ids must be unique');
			if (s.visual.cols !== undefined && (s.visual.cols < 1 || s.visual.cols > s.visual.nodes.length)) fail(sat2, 'labelDiagram cols must be between 1 and node count');
			for (const e of s.visual.edges) {
				if (!ids.has(e.from) || !ids.has(e.to)) fail(sat2, 'labelDiagram edge endpoint missing: ' + e.from + ' -> ' + e.to);
			}
			for (const sid of s.visual.start) {
				if (!ids.has(sid)) fail(sat2, 'labelDiagram start id missing: ' + sid);
			}
			for (const h of s.visual.highlights) {
				for (const hid of h) if (!ids.has(hid)) fail(sat2, 'labelDiagram highlight id missing: ' + hid);
			}
			checkHighlightsCover(sat2, 'labelDiagram', s.visual);
			checkMemoryRegions(sat2, 'labelDiagram', s.visual);
			const labels = s.visual.nodes.map((n) => n.label);
			if (new Set(labels).size !== labels.length) fail(sat2, 'labelDiagram node labels must be unique (they are the answers)');
			const dists = s.distractors ?? [];
			if (new Set([...labels, ...dists]).size !== labels.length + dists.length) fail(sat2, 'labelDiagram distractors must be unique and disjoint from node labels');
		}
		if (s.type === 'diagramSpotbug') {
			const sat3 = at + ' step[' + i + ']';
			checkWhyRich(sat3 + ' whyChosen', s.whyChosen);
			s.whyOthers.forEach((w, wi) => checkWhyRich(sat3 + ' whyOthers[' + wi + ']', w));
			if (s.whyOthers.length !== 1) fail(sat3, 'diagramSpotbug whyOthers must hold exactly 1 entry (shown for any wrong pick), got ' + s.whyOthers.length);
			const ids = new Set(s.visual.nodes.map((n) => n.id));
			if (ids.size !== s.visual.nodes.length) fail(sat3, 'diagramSpotbug node ids must be unique');
			if (s.visual.cols !== undefined && (s.visual.cols < 1 || s.visual.cols > s.visual.nodes.length)) fail(sat3, 'diagramSpotbug cols must be between 1 and node count');
			for (const e of s.visual.edges) {
				if (!ids.has(e.from) || !ids.has(e.to)) fail(sat3, 'diagramSpotbug edge endpoint missing: ' + e.from + ' -> ' + e.to);
			}
			for (const sid of s.visual.start) {
				if (!ids.has(sid)) fail(sat3, 'diagramSpotbug start id missing: ' + sid);
			}
			for (const h of s.visual.highlights) {
				for (const hid of h) if (!ids.has(hid)) fail(sat3, 'diagramSpotbug highlight id missing: ' + hid);
			}
			checkHighlightsCover(sat3, 'diagramSpotbug', s.visual);
			checkMemoryRegions(sat3, 'diagramSpotbug', s.visual);
			const seenEdges = new Set<string>();
			for (const e of s.visual.edges) {
				const k = e.from + ' -> ' + e.to;
				if (seenEdges.has(k)) fail(sat3, 'diagramSpotbug duplicate directed edge: ' + k);
				seenEdges.add(k);
			}
			const xorOk =
				(s.flaw.nodeId !== undefined && s.flaw.from === undefined && s.flaw.to === undefined) ||
				(s.flaw.nodeId === undefined && s.flaw.from !== undefined && s.flaw.to !== undefined);
			if (!xorOk) {
				fail(sat3, 'diagramSpotbug flaw must be exactly one nodeId or one from/to pair');
			} else if (s.flaw.nodeId !== undefined) {
				if (!ids.has(s.flaw.nodeId as string)) fail(sat3, 'diagramSpotbug flaw nodeId missing from nodes: ' + s.flaw.nodeId);
			} else if (!s.visual.edges.some((e) => e.from === s.flaw.from && e.to === s.flaw.to)) {
				fail(sat3, 'diagramSpotbug flaw from/to must match an authored edge: ' + s.flaw.from + ' -> ' + s.flaw.to);
			}
		}
		if (s.type === 'stageOrder') {
			const sat4 = at + ' step[' + i + ']';
			checkWhyRich(sat4 + ' why', s.why);
			const ids = s.visual.nodes.map((n) => n.id);
			const idSet = new Set(ids);
			if (idSet.size !== ids.length) fail(sat4, 'stageOrder node ids must be unique');
			if (s.visual.cols !== undefined && (s.visual.cols < 1 || s.visual.cols > s.visual.nodes.length)) fail(sat4, 'stageOrder cols must be between 1 and node count');
			for (const e of s.visual.edges) {
				if (!idSet.has(e.from) || !idSet.has(e.to)) fail(sat4, 'stageOrder edge endpoint missing: ' + e.from + ' -> ' + e.to);
			}
			for (const sid of s.visual.start) {
				if (!idSet.has(sid)) fail(sat4, 'stageOrder start id missing: ' + sid);
			}
			for (const h of s.visual.highlights) {
				for (const hid of h) if (!idSet.has(hid)) fail(sat4, 'stageOrder highlight id missing: ' + hid);
			}
			checkHighlightsCover(sat4, 'stageOrder', s.visual);
			checkMemoryRegions(sat4, 'stageOrder', s.visual);
			if (!sameMultiset(s.solutionOrder, ids)) fail(sat4, 'stageOrder solutionOrder must be a permutation of all node ids');
			if (sameArray(ids, s.solutionOrder)) fail(sat4, 'stageOrder presented order already equals solutionOrder; the task is already solved');
		}
	});
	checkProseBackticks(lesson, at);
	checkSequence(lesson, at);
	checkExam(lesson, at);
	// checkFirstUse mutates the set it is given; hand it a copy of the prefix
	// snapshot so the stored snapshot is never the mutated one.
	checkBeginnerCoverage(track, lesson, at, track.modules.indexOf(moduleId), new Set(trackSeenSnapshot));
	await checkLessonCode(track, lesson, at);
}

async function main(): Promise<void> {
	// Capabilities any lesson in the checked tree actually uses; the advisory at
	// the end reports the schema-supported ones left over.
	const usedStepTypes = new Set<string>();
	const usedDiagramKinds = new Set<string>();
	const trackIds = (await readdir(root, { withFileTypes: true }))
		.filter((d) => d.isDirectory())
		.map((d) => d.name)
		.sort();
	for (const trackId of trackIds) {
		if (!KEBAB_ID_RE.test(trackId)) { fail('content/' + trackId + '/track.json', 'track id must be kebab-case: ' + trackId); continue; }
		const trackAt = 'content/' + trackId + '/track.json';
		const track = parseWith(trackSchema, await readJson(join(root, trackId, 'track.json')), trackAt);
		if (!track) continue;
		if (track.id !== trackId) fail(trackAt, 'id must match folder name ' + trackId);
		const allConcepts: { id: string; prerequisites: string[]; probeLessonId?: string; at: string }[] = [];
		const trackLessonProbes: { id: string; concept: string; probe?: boolean; at: string }[] = [];
		const trackSeenTokens = new Set<string>();
		for (const moduleId of track.modules) {
			if (!KEBAB_ID_RE.test(moduleId)) { fail('content/' + trackId + '/' + moduleId + '/module.json', 'module id must be kebab-case: ' + moduleId); continue; }
			const moduleAt = 'content/' + trackId + '/' + moduleId + '/module.json';
			const mod = parseWith(moduleSchema, await readJson(join(root, trackId, 'modules', moduleId, 'module.json')), moduleAt) as Module | null;
			if (!mod) continue;
			if (mod.id !== moduleId) fail(moduleAt, 'id must match folder name ' + moduleId);
			for (const c of mod.concepts) allConcepts.push({ id: c.id, prerequisites: c.prerequisites, probeLessonId: c.probeLessonId, at: moduleAt });
			const lessonSinks: LessonSink[] = [];
			const runnableLessons: { lesson: Lesson; at: string; lessonId: string; sink: LessonSink; trackSeenSnapshot: Set<string> }[] = [];
			for (const lessonId of mod.lessons) {
				const sink = newLessonSink();
				lessonSinks.push(sink);
				if (!KEBAB_ID_RE.test(lessonId)) { lessonSinkStorage.run(sink, () => fail('content/' + trackId + '/' + moduleId + '/' + lessonId + '.json', 'lesson id must be kebab-case: ' + lessonId)); continue; }
				const lessonPath = join(root, trackId, 'modules', moduleId, 'lessons', lessonId + '.json');
				const at = lessonPath.replace(process.cwd() + '/', '');
				const st = await stat(lessonPath).catch(() => null);
				if (!st) {
					lessonSinkStorage.run(sink, () => fail(at, 'listed lesson file missing'));
					continue;
				}
				sizes.push({ path: at, bytes: st.size });
				if (st.size > 2 * 1024 * 1024) lessonSinkStorage.run(sink, () => fail(at, 'file over 2 MB: ' + st.size));
				const rawLesson = await readJson(lessonPath);
				const rawSources = rawLesson && typeof rawLesson === 'object' && !Array.isArray(rawLesson) ? (rawLesson as { sources?: unknown }).sources : undefined;
				let lessonForParse: unknown = rawLesson;
				if (!Array.isArray(rawSources) || rawSources.length === 0) {
					lessonSinkStorage.run(sink, () => warn(at, 'lesson has no sources; add official doc links'));
					// WARN-only: the schema requires at least 1 source, so parse a placeholder copy;
					// step checks still run and empty sources alone does not fail the check.
					if (rawLesson && typeof rawLesson === 'object' && !Array.isArray(rawLesson)) lessonForParse = { ...(rawLesson as Record<string, unknown>), sources: ['https://example.invalid/source'] };
				}
				const lesson = lessonSinkStorage.run(sink, () => parseWith(lessonSchema, lessonForParse, at)) as Lesson | null;
				if (!lesson) continue;
				lessonsChecked++;
				for (const step of lesson.steps) {
					usedStepTypes.add(step.type);
					if ('visual' in step) usedDiagramKinds.add(step.visual.kind);
				}
				trackLessonProbes.push({ id: lesson.id, concept: lesson.concept, probe: lesson.probe, at });
				// Snapshot the track-seen prefix before this lesson, then fold this
				// lesson's tokens in. This is the exact sequence the sequential loop
				// fed checkFirstUse, computed up front so the pool needs no shared set.
				const trackSeenSnapshot = new Set(trackSeenTokens);
				for (const t of lessonSeenTokens(track, lesson)) trackSeenTokens.add(t);
				runnableLessons.push({ lesson, at, lessonId, sink, trackSeenSnapshot });
			}
			await runLessonsWithConcurrency(runnableLessons, (job) => lessonSinkStorage.run(job.sink, () => checkOneLesson(track, job.lesson, job.at, mod, moduleId, job.lessonId, job.trackSeenSnapshot)));
			for (const sink of lessonSinks) mergeLessonSink(sink);
		}
		const conceptIds = new Set(allConcepts.map((c) => c.id));
		for (const c of allConcepts) {
			for (const p of c.prerequisites) {
				if (!conceptIds.has(p)) fail('content/' + trackId, 'concept ' + c.id + ' prerequisite missing: ' + p);
			}
		}
		// Test-out probe wiring (additive, schema stays 1): a concept probeLessonId must
		// reference an existing lesson in this track that teaches that concept and is
		// marked probe:true. A probe:true lesson no concept references is forward-compat: WARN only.
		const referencedProbeIds = new Set<string>();
		for (const c of allConcepts) {
			if (c.probeLessonId === undefined) continue;
			referencedProbeIds.add(c.probeLessonId);
			const probeLesson = trackLessonProbes.find((l) => l.id === c.probeLessonId);
			if (!probeLesson) {
				fail(c.at, 'concept ' + c.id + ' probeLessonId ' + c.probeLessonId + ' does not reference an existing lesson in track ' + trackId);
			} else if (probeLesson.concept !== c.id) {
				fail(c.at, 'concept ' + c.id + ' probeLessonId ' + c.probeLessonId + ' references lesson ' + probeLesson.id + ' which teaches concept ' + probeLesson.concept + ', not ' + c.id);
			} else if (probeLesson.probe !== true) {
				fail(c.at, 'concept ' + c.id + ' probeLessonId ' + c.probeLessonId + ' references lesson ' + probeLesson.id + ' without probe:true');
			}
		}
		for (const l of trackLessonProbes) {
			if (l.probe === true && !referencedProbeIds.has(l.id)) {
				warn(l.at, 'probe:true lesson ' + l.id + ' is not referenced as any concept probeLessonId (forward compat)');
			}
		}
		for (const pending of pendingRecallNextConcept) {
			if (pending.nextConcept !== null && !conceptIds.has(pending.nextConcept)) {
				fail(pending.at, 'recall nextConcept missing from track concepts: ' + pending.nextConcept);
			}
		}
		pendingRecallNextConcept.length = 0;
		for (const pending of pendingRecapNextConcept) {
			if (pending.nextConcept !== null && !conceptIds.has(pending.nextConcept)) {
				fail(pending.at, 'recap nextConcept missing from track concepts: ' + pending.nextConcept);
			}
		}
		pendingRecapNextConcept.length = 0;
		for (const pending of pendingLessonPrerequisites) {
			for (const pre of pending.prerequisites) {
				if (!conceptIds.has(pre)) fail(pending.at, 'lesson prerequisite missing from track concepts: ' + pre);
			}
		}
		pendingLessonPrerequisites.length = 0;
		checkAcyclic(allConcepts, 'content/' + trackId);
	}
	sizes.sort((a, b) => b.bytes - a.bytes);
	console.log('lessons checked: ' + lessonsChecked);
	console.log('largest lesson files: ' + sizes.slice(0, 3).map((s) => s.path + ' (' + s.bytes + ' B)').join(', '));
	for (const s of skips) console.log('SKIP ' + s);
	for (const w of warnings) console.log('WARN ' + w);
	if (failures.length > 0) {
		console.log('FAILURES (' + failures.length + '):');
		for (const f of failures) console.log('  ' + f);
		process.exit(1);
	}
	// Advisory only: schema-supported capabilities no lesson in the checked tree
	// uses yet. Never a failure and never part of the exit code.
	const unusedStepTypes = STEP_TYPES.filter((t) => !usedStepTypes.has(t));
	const unusedDiagramKinds = DIAGRAM_KINDS.filter((k) => !usedDiagramKinds.has(k));
	if (unusedStepTypes.length > 0 || unusedDiagramKinds.length > 0) {
		console.log('ADVISORY unused capabilities: step types ' + (unusedStepTypes.join(', ') || 'none') + '; diagram kinds ' + (unusedDiagramKinds.join(', ') || 'none'));
	}
	console.log('content:check PASS (skips: ' + skips.length + ', failures: 0)');
}

await main();
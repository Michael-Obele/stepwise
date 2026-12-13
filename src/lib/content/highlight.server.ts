import { createHighlighter, type Highlighter } from 'shiki';
import type { HighlightedCode, HighlightToken, Lesson } from './types';

// Server-only syntax highlighting for display snippets (CodeBlock steps and
// the landing demo). Never import from client code: the singleton below is
// created once per server process and languages load lazily on first use.
// Theme choice: github-light/github-dark are neutral, high-contrast built-ins
// whose default foregrounds read well on the paper (#faf8f3) light surface
// and the pine-950 (#071613) dark surface the highlighted CodeBlock uses.
const LIGHT_THEME = 'github-light' as const;
const DARK_THEME = 'github-dark' as const;

type ShikiLang = 'dart' | 'go' | 'rust' | 'python';

// The one language/profile -> Shiki grammar map. Accepts a step lang
// ('go', 'Go') or a track profile ('go-run', 'dart-test'): the -run/-test
// suffix is stripped before lookup. Anything else (generated packs and
// other profiles) maps to null, which callers render as plain text.
const LANG_MAP: Record<string, ShikiLang> = {
	dart: 'dart',
	go: 'go',
	rust: 'rust',
	python: 'python'
};

export function shikiLangFor(langOrProfile: string | undefined | null): ShikiLang | null {
	if (!langOrProfile) return null;
	const key = langOrProfile.trim().toLowerCase().replace(/-(run|test)$/, '');
	return LANG_MAP[key] ?? null;
}

let highlighterPromise: Promise<Highlighter> | null = null;
const langLoads = new Map<ShikiLang, Promise<void>>();

function getHighlighter(): Promise<Highlighter> {
	highlighterPromise ??= createHighlighter({ themes: [LIGHT_THEME, DARK_THEME], langs: [] });
	return highlighterPromise;
}

function ensureLanguage(highlighter: Highlighter, lang: ShikiLang): Promise<void> {
	let pending = langLoads.get(lang);
	if (!pending) {
		pending = highlighter.loadLanguage(lang).then(() => {});
		// A failed load must not poison the cache: later calls may retry.
		pending.catch(() => langLoads.delete(lang));
		langLoads.set(lang, pending);
	}
	return pending;
}

// AA remaps measured M8 against paper #faf8f3 / pine-950 #071613: github-light
// keyword red #D73A49 is 4.31:1, orange #E36209 is 3.29:1, and the shared comment
// grey #6A737D is 3.85:1 in the dark theme. Remapped values pass 4.5:1 on both
// surfaces, including the amber highlighted-line tint (bg-amber-300/15).
const LIGHT_TOKEN_REMAP: Record<string, string> = { '#D73A49': '#BE123C', '#E36209': '#9A4A08', '#6A737D': '#5F6B7A' };
const DARK_TOKEN_REMAP: Record<string, string> = { '#6A737D': '#9AA7B4' };

/**
 * Tokenize one display snippet for both themes. Returns null (plain-text
 * fallback) for unknown languages, any tokenizer error, or when the token
 * stream does not reconstruct the source line for line.
 */
export async function highlightCode(code: string, langOrProfile: string | undefined | null): Promise<HighlightedCode | null> {
	const lang = shikiLangFor(langOrProfile);
	if (!lang || typeof code !== 'string') return null;
	try {
		const highlighter = await getHighlighter();
		await ensureLanguage(highlighter, lang);
		const result = highlighter.codeToTokens(code, {
			lang,
			themes: { light: LIGHT_THEME, dark: DARK_THEME },
			defaultColor: false
		});
		const expectedLines = code.split('\n');
		if (result.tokens.length !== expectedLines.length) return null;
		const lines: HighlightToken[][] = [];
		for (let i = 0; i < result.tokens.length; i++) {
			const lineTokens = result.tokens[i];
			if (lineTokens.map((t) => t.content).join('') !== expectedLines[i]) return null;
			lines.push(
				lineTokens.map((t) => {
					const rawLight = t.htmlStyle?.['--shiki-light'] ?? t.htmlStyle?.['--shiki-dark'] ?? '';
					const rawDark = t.htmlStyle?.['--shiki-dark'] ?? rawLight;
					const light = LIGHT_TOKEN_REMAP[rawLight.toUpperCase()] ?? rawLight;
					const dark = DARK_TOKEN_REMAP[rawDark.toUpperCase()] ?? rawDark;
					const token: HighlightToken = { text: t.content, light };
					if (dark !== light) token.dark = dark;
					return token;
				})
			);
		}
		return { lines };
	} catch {
		return null;
	}
}

const CODE_BLOCK_STEP_TYPES = new Set(['showCode', 'predict', 'run', 'trace', 'spotbug']);

/**
 * Tokenize display snippets of a lesson in place: whole-code steps
 * (showCode, predict, run, trace, spotbug), fill code with each {{id}}
 * blank replaced by the placeholder word `blank` (the client splits token
 * text on those spans and renders its selects there), every parsons line,
 * every order item, and every match pair's left/right strings. Steps with
 * their own lang use it; fill/order/match carry none, so they use
 * `trackLang` (the track slug the lesson page already passes as lang).
 * Editors (edit starter/solution/tests), fixedCode, and other step types
 * are left untouched. Unknown languages simply get no highlight field and
 * render exactly as before. Safe on malformed preview drafts: non-object
 * steps and non-string code/lang/text are skipped. No size caps exist in
 * highlightCode beyond the schema maxLengths on these fields.
 */
export async function highlightLessonSteps(lesson: Lesson, trackLang?: string): Promise<Lesson> {
	if (!lesson || !Array.isArray(lesson.steps)) return lesson;
	for (const step of lesson.steps) {
		if (!step || typeof step !== 'object') continue;
		if (CODE_BLOCK_STEP_TYPES.has(step.type)) {
			const candidate = step as { code?: unknown; lang?: unknown; highlightedCode?: HighlightedCode };
			if (typeof candidate.code !== 'string' || typeof candidate.lang !== 'string') continue;
			candidate.highlightedCode = (await highlightCode(candidate.code, candidate.lang)) ?? undefined;
		} else if (step.type === 'fill') {
			const candidate = step as { code?: unknown; highlightedCode?: HighlightedCode };
			if (typeof candidate.code !== 'string') continue;
			const placeholderCode = candidate.code.replace(/\{\{[^}]+\}\}/g, 'blank');
			candidate.highlightedCode = (await highlightCode(placeholderCode, trackLang)) ?? undefined;
		} else if (step.type === 'parsons') {
			if (typeof step.lang !== 'string' || !Array.isArray(step.lines)) continue;
			for (const line of step.lines) {
				if (!line || typeof line !== 'object' || typeof line.code !== 'string') continue;
				line.highlightedCode = (await highlightCode(line.code, step.lang)) ?? undefined;
			}
		} else if (step.type === 'order') {
			if (!Array.isArray(step.items)) continue;
			for (const item of step.items) {
				if (!item || typeof item !== 'object' || typeof item.text !== 'string') continue;
				item.highlightedCode = (await highlightCode(item.text, trackLang)) ?? undefined;
			}
		} else if (step.type === 'match') {
			if (!Array.isArray(step.pairs)) continue;
			for (const pair of step.pairs) {
				if (!pair || typeof pair !== 'object') continue;
				if (typeof pair.left === 'string') pair.highlightedLeft = (await highlightCode(pair.left, trackLang)) ?? undefined;
				if (typeof pair.right === 'string') pair.highlightedRight = (await highlightCode(pair.right, trackLang)) ?? undefined;
			}
		}
	}
	return lesson;
}

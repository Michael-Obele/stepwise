// Safe markdown subset parser for AI answers. Hand-rolled by design: no
// external parser, no HTML parsing, no raw HTML output. The renderer emits
// text nodes only, so <, > and & in the source stay literal characters.
//
// Supported blocks: ATX headings (#..####), paragraphs, fenced code
// (trailing-language fences), flat ordered/unordered lists, blockquotes.
// Supported inline: single-backtick code spans, [label](https://...) links,
// **strong**, *em* and _em_. Inline parsing is a single pass that tries, at
// each position, code spans first, then links, then strong, then em.
// Strong/em recurse once into their contents (allowing the other emphasis
// kind, code and links inside), so triple-asterisk and deeply nested
// emphasis are best-effort only.
//
// Documented limits (everything unsupported renders as literal text):
// - No __strong__, strikethrough, images, tables, setext headings, HTML,
//   autolinks, reference links, or multi-backtick inline code runs.
// - Link labels are plain text (no nested formatting or nested links), and
//   only hrefs starting with https:// (case-insensitive, no whitespace or
//   quotes/brackets) become links; every other scheme renders the whole
//   [label](href) source literally.
// - Lists are flat: up to 3 leading spaces are stripped and nested-looking
//   items join the same list. Continuation lines under an item are not
//   supported.
// - Heading levels clamp into 2|3|4 here (# -> 2, ## -> 3, ###/#### -> 4);
//   MarkdownText maps those to h3/h4/h5 so an answer never emits h1/h2.
// - Unclosed markers (**, *, _, backtick, link parens) stay literal text.
// - Emphasis nesting is capped at 20 levels; deeper markers stay literal.

export type Span =
	| { kind: 'text'; text: string }
	| { kind: 'strong'; spans: Span[] }
	| { kind: 'em'; spans: Span[] }
	| { kind: 'code'; text: string }
	| { kind: 'link'; text: string; href: string };

export type Block =
	| { kind: 'paragraph'; spans: Span[] }
	| { kind: 'heading'; level: 2 | 3 | 4; spans: Span[] }
	| { kind: 'code'; lang?: string; text: string }
	| { kind: 'list'; ordered: boolean; items: Span[][] }
	| { kind: 'quote'; spans: Span[] };

export type MarkdownSpan = Span;
export type MarkdownBlock = Block;

const HREF_RE = /^https:\/\/[^\s"'()<>`]+$/i;

function isHttpsHref(href: string): boolean {
	return href.length > 'https://'.length && HREF_RE.test(href);
}

type Forbid = 'strong' | 'em' | undefined;

const MAX_EMPHASIS_DEPTH = 20;

function parseInline(source: string, forbid?: Forbid, depth = 0): Span[] {
	const spans: Span[] = [];
	let buf = '';
	const flush = (): void => {
		if (buf !== '') {
			spans.push({ kind: 'text', text: buf });
			buf = '';
		}
	};
	let i = 0;
	while (i < source.length) {
		const ch = source[i];

		// Code spans first: a single backtick run of length 1.
		if (ch === '`') {
			const close = source.indexOf('`', i + 1);
			if (close > i + 1) {
				flush();
				spans.push({ kind: 'code', text: source.slice(i + 1, close) });
				i = close + 1;
				continue;
			}
			buf += ch;
			i++;
			continue;
		}

		// Links: [text](href), https only. Anything else is literal source.
		if (ch === '[') {
			const closeBracket = source.indexOf(']', i + 1);
			if (closeBracket > i + 1 && source[closeBracket + 1] === '(') {
				const closeParen = source.indexOf(')', closeBracket + 2);
				if (closeParen !== -1) {
					const label = source.slice(i + 1, closeBracket);
					const href = source.slice(closeBracket + 2, closeParen).trim();
					if (isHttpsHref(href)) {
						flush();
						spans.push({ kind: 'link', text: label, href });
					} else {
						buf += source.slice(i, closeParen + 1);
					}
					i = closeParen + 1;
					continue;
				}
			}
			buf += ch;
			i++;
			continue;
		}

		// Strong: ** only (__ is not supported and stays literal).
		if (forbid !== 'strong' && source.startsWith('**', i)) {
			if (depth >= MAX_EMPHASIS_DEPTH) { buf += '**'; i += 2; continue; }
			const close = source.indexOf('**', i + 2);
			if (close > i + 2) {
				flush();
				spans.push({ kind: 'strong', spans: parseInline(source.slice(i + 2, close), 'strong', depth + 1) });
				i = close + 2;
				continue;
			}
			buf += '**';
			i += 2;
			continue;
		}

		// Emphasis: *em* (skipping ** pairs when hunting the close) and _em_
		// (word-boundary underscores only, so snake_case stays literal).
		if (forbid !== 'em' && ch === '*') {
			if (depth >= MAX_EMPHASIS_DEPTH) { buf += ch; i++; continue; }
			let close = -1;
			for (let j = i + 1; j < source.length; j++) {
				if (source[j] === '*' && source[j - 1] !== '*' && source[j + 1] !== '*') {
					close = j;
					break;
				}
			}
			if (close > i + 1) {
				const inner = source.slice(i + 1, close);
				if (inner.trim() === inner && inner !== '') {
					flush();
					spans.push({ kind: 'em', spans: parseInline(inner, 'em', depth + 1) });
					i = close + 1;
					continue;
				}
			}
			buf += ch;
			i++;
			continue;
		}
		if (forbid !== 'em' && ch === '_') {
			if (depth >= MAX_EMPHASIS_DEPTH) { buf += ch; i++; continue; }
			const prev = i > 0 ? source[i - 1] : '';
			const prevOk = prev === '' || !/[A-Za-z0-9_]/.test(prev);
			if (prevOk) {
				let close = -1;
				for (let j = i + 1; j < source.length; j++) {
					if (source[j] !== '_') continue;
					const next = j + 1 < source.length ? source[j + 1] : '';
					if (next === '' || !/[A-Za-z0-9_]/.test(next)) {
						close = j;
						break;
					}
				}
				if (close > i + 1) {
					const inner = source.slice(i + 1, close);
					if (inner.trim() === inner && inner !== '') {
						flush();
						spans.push({ kind: 'em', spans: parseInline(inner, 'em', depth + 1) });
						i = close + 1;
						continue;
					}
				}
			}
			buf += ch;
			i++;
			continue;
		}

		buf += ch;
		i++;
	}
	flush();
	return spans;
}

const HEADING_RE = /^(#{1,4})\s+(.*)$/;
const UNORDERED_RE = /^[-*]\s+(.*)$/;
const ORDERED_RE = /^\d+[.)]\s+(.*)$/;

function stripBlockIndent(line: string): string {
	return line.replace(/^ {0,3}/, '');
}

function fenceLang(stripped: string): string | undefined {
	const rest = stripped.slice(3).trim();
	if (rest === '') return undefined;
	return rest.split(/\s+/)[0];
}

function isFence(stripped: string): boolean {
	return stripped.startsWith('```');
}

function listItem(stripped: string): { ordered: boolean; content: string } | null {
	const unordered = stripped.match(UNORDERED_RE);
	if (unordered) return { ordered: false, content: unordered[1] };
	const ordered = stripped.match(ORDERED_RE);
	if (ordered) return { ordered: true, content: ordered[1] };
	return null;
}

function quoteContent(stripped: string): string | null {
	if (stripped === '>') return '';
	if (stripped.startsWith('> ')) return stripped.slice(2);
	return null;
}

function isBlockStart(stripped: string): boolean {
	return (
		HEADING_RE.test(stripped) ||
		isFence(stripped) ||
		listItem(stripped) !== null ||
		quoteContent(stripped) !== null
	);
}

export function parseMarkdown(text: string): Block[] {
	const normalized = text.replace(/\r\n|\r/g, '\n');
	if (normalized.trim() === '') return [];
	const lines = normalized.split('\n');
	const blocks: Block[] = [];
	let i = 0;
	while (i < lines.length) {
		if (lines[i].trim() === '') {
			i++;
			continue;
		}
		const stripped = stripBlockIndent(lines[i]);

		if (isFence(stripped)) {
			const lang = fenceLang(stripped);
			const codeLines: string[] = [];
			i++;
			while (i < lines.length && !isFence(stripBlockIndent(lines[i]))) {
				codeLines.push(lines[i]);
				i++;
			}
			if (i < lines.length) i++; // consume the closing fence
			blocks.push(
				lang === undefined
					? { kind: 'code', text: codeLines.join('\n') }
					: { kind: 'code', lang, text: codeLines.join('\n') }
			);
			continue;
		}

		const heading = stripped.match(HEADING_RE);
		if (heading) {
			const level = Math.min(4, heading[1].length + 1) as 2 | 3 | 4;
			blocks.push({ kind: 'heading', level, spans: parseInline(heading[2].trim()) });
			i++;
			continue;
		}

		const firstItem = listItem(stripped);
		if (firstItem) {
			const items: Span[][] = [];
			while (i < lines.length && lines[i].trim() !== '') {
				const item = listItem(stripBlockIndent(lines[i]));
				if (!item || item.ordered !== firstItem.ordered) break;
				items.push(parseInline(item.content));
				i++;
			}
			blocks.push({ kind: 'list', ordered: firstItem.ordered, items });
			continue;
		}

		const firstQuote = quoteContent(stripped);
		if (firstQuote !== null) {
			const quoteLines: string[] = [firstQuote];
			i++;
			while (i < lines.length && lines[i].trim() !== '') {
				const content = quoteContent(stripBlockIndent(lines[i]));
				if (content === null) break;
				quoteLines.push(content);
				i++;
			}
			blocks.push({ kind: 'quote', spans: parseInline(quoteLines.join('\n')) });
			continue;
		}

		const paraLines: string[] = [];
		while (i < lines.length && lines[i].trim() !== '') {
			if (paraLines.length > 0 && isBlockStart(stripBlockIndent(lines[i]))) break;
			paraLines.push(lines[i]);
			i++;
		}
		blocks.push({ kind: 'paragraph', spans: parseInline(paraLines.join('\n')) });
	}
	return blocks;
}
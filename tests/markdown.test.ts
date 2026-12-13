import { describe, expect, test } from 'bun:test';
import { parseMarkdown, type Block, type Span } from '../src/lib/ai/markdown';

function spansOf(block: Block | undefined): Span[] {
	if (!block || block.kind === 'code' || block.kind === 'list') {
		throw new Error('expected a block with spans');
	}
	return block.spans;
}

function collectSpans(spans: Span[], out: Span[] = []): Span[] {
	for (const span of spans) {
		out.push(span);
		if (span.kind === 'strong' || span.kind === 'em') collectSpans(span.spans, out);
	}
	return out;
}

function allSpans(blocks: Block[]): Span[] {
	const out: Span[] = [];
	for (const block of blocks) {
		if (block.kind === 'list') {
			for (const item of block.items) collectSpans(item, out);
		} else if (block.kind !== 'code') {
			collectSpans(block.spans, out);
		}
	}
	return out;
}

function plainText(spans: Span[]): string {
	let out = '';
	for (const span of spans) {
		if (span.kind === 'text' || span.kind === 'code' || span.kind === 'link') out += span.text;
		else out += plainText(span.spans);
	}
	return out;
}

describe('parseMarkdown inline', () => {
	test('parses bold, italic and code spans', () => {
		const blocks = parseMarkdown('A **bold** word, *italic* and `code` end.');
		expect(blocks).toHaveLength(1);
		expect(blocks[0].kind).toBe('paragraph');
		const spans = spansOf(blocks[0]);
		expect(spans).toEqual([
			{ kind: 'text', text: 'A ' },
			{ kind: 'strong', spans: [{ kind: 'text', text: 'bold' }] },
			{ kind: 'text', text: ' word, ' },
			{ kind: 'em', spans: [{ kind: 'text', text: 'italic' }] },
			{ kind: 'text', text: ' and ' },
			{ kind: 'code', text: 'code' },
			{ kind: 'text', text: ' end.' }
		]);
	});

	test('parses underscore emphasis', () => {
		const spans = spansOf(parseMarkdown('a _calm_ word')[0]);
		expect(spans).toContainEqual({ kind: 'em', spans: [{ kind: 'text', text: 'calm' }] });
	});

	test('code span wins over emphasis markers inside it', () => {
		const spans = spansOf(parseMarkdown('use `**not bold**` here')[0]);
		expect(spans).toContainEqual({ kind: 'code', text: '**not bold**' });
	});

	test('nested emphasis inside strong parses', () => {
		const spans = spansOf(parseMarkdown('**bold with *italic* inside**')[0]);
		expect(spans).toEqual([
			{
				kind: 'strong',
				spans: [
					{ kind: 'text', text: 'bold with ' },
					{ kind: 'em', spans: [{ kind: 'text', text: 'italic' }] },
					{ kind: 'text', text: ' inside' }
				]
			}
		]);
	});

	test('unclosed strong and code markers stay literal', () => {
		const strong = spansOf(parseMarkdown('a **never closed')[0]);
		expect(plainText(strong)).toBe('a **never closed');
		expect(strong.some((s) => s.kind === 'strong')).toBe(false);

		const code = spansOf(parseMarkdown('a `never closed')[0]);
		expect(plainText(code)).toBe('a `never closed');
		expect(code.some((s) => s.kind === 'code')).toBe(false);
	});

	test('deeply nested emphasis is depth-bounded and does not overflow', () => {
		let opens = '';
		for (let i = 0; i < 60; i++) opens += i % 2 === 0 ? '**a' : '*b';
		let closes = '';
		for (let i = 59; i >= 0; i--) closes += i % 2 === 0 ? '**' : '*';
		const spans = spansOf(parseMarkdown(opens + 'core' + closes)[0]);
		const depth = (list: Span[]): number =>
			list.reduce((m, s) => Math.max(m, s.kind === 'strong' || s.kind === 'em' ? 1 + depth(s.spans) : 0), 0);
		expect(depth(spans)).toBeLessThanOrEqual(20);
		expect(plainText(spans)).toContain('core');
	});

	test('accepts https links and keeps the label as plain text', () => {
		const spans = spansOf(parseMarkdown('see [the docs](https://example.com/docs) now')[0]);
		expect(spans).toContainEqual({ kind: 'link', text: 'the docs', href: 'https://example.com/docs' });
	});

	test('accepts an uppercase HTTPS scheme', () => {
		const spans = spansOf(parseMarkdown('[x](HTTPS://EXAMPLE.COM/a)')[0]);
		expect(spans).toContainEqual({ kind: 'link', text: 'x', href: 'HTTPS://EXAMPLE.COM/a' });
	});

	test('javascript, data and relative links render literally (no link span)', () => {
		for (const source of [
			'[click](javascript:alert(1))',
			'[click](data:text/html,hi)',
			'[click](/local/path)',
			'[click](http://example.com)'
		]) {
			const blocks = parseMarkdown(source);
			expect(allSpans(blocks).some((s) => s.kind === 'link')).toBe(false);
			expect(plainText(spansOf(blocks[0]))).toBe(source);
		}
	});

	test('raw HTML parses to plain text spans with the literal characters', () => {
		const source = '<script>alert(1)</script>';
		const blocks = parseMarkdown(source);
		expect(blocks).toHaveLength(1);
		expect(blocks[0].kind).toBe('paragraph');
		const spans = spansOf(blocks[0]);
		expect(spans.every((s) => s.kind === 'text')).toBe(true);
		expect(plainText(spans)).toBe(source);
		expect(blocks.some((b) => b.kind === 'code')).toBe(false);
	});
});

describe('parseMarkdown blocks', () => {
	test('heading levels clamp to 2, 3 and 4', () => {
		const blocks = parseMarkdown('# One\n\n## Two\n\n### Three\n\n#### Four');
		expect(blocks.map((b) => b.kind)).toEqual(['heading', 'heading', 'heading', 'heading']);
		expect(blocks.map((b) => (b.kind === 'heading' ? b.level : null))).toEqual([2, 3, 4, 4]);
		expect(plainText(spansOf(blocks[0]))).toBe('One');
	});

	test('five hashes is not a heading', () => {
		const blocks = parseMarkdown('##### Five');
		expect(blocks[0].kind).toBe('paragraph');
	});

	test('unordered list groups consecutive items, strong inside an item parses', () => {
		const blocks = parseMarkdown('- first\n- second with **bold**\n* third marker\n\nAfter');
		expect(blocks).toHaveLength(2);
		const list = blocks[0];
		if (list.kind !== 'list') throw new Error('expected list');
		expect(list.ordered).toBe(false);
		expect(list.items).toHaveLength(3);
		expect(plainText(list.items[1])).toBe('second with bold');
		expect(list.items[1]).toContainEqual({
			kind: 'strong',
			spans: [{ kind: 'text', text: 'bold' }]
		});
		expect(blocks[1].kind).toBe('paragraph');
	});

	test('ordered list groups numbered and parenthesised items', () => {
		const blocks = parseMarkdown('1. first\n2) second\n3. third');
		expect(blocks).toHaveLength(1);
		const list = blocks[0];
		if (list.kind !== 'list') throw new Error('expected list');
		expect(list.ordered).toBe(true);
		expect(list.items.map((item) => plainText(item))).toEqual(['first', 'second', 'third']);
	});

	test('indented list items (up to 3 spaces) join the same flat list', () => {
		const blocks = parseMarkdown('- top\n  - nested-looking');
		const list = blocks[0];
		if (list.kind !== 'list') throw new Error('expected list');
		expect(list.items).toHaveLength(2);
	});

	test('fenced code with lang keeps blank lines and drops the fences', () => {
		const blocks = parseMarkdown('Before\n\n```python\nx = 1\n\ny = 2\n```\n\nAfter');
		expect(blocks.map((b) => b.kind)).toEqual(['paragraph', 'code', 'paragraph']);
		const fence = blocks[1];
		if (fence.kind !== 'code') throw new Error('expected code');
		expect(fence.lang).toBe('python');
		expect(fence.text).toBe('x = 1\n\ny = 2');
	});

	test('unclosed fence consumes the rest as code', () => {
		const blocks = parseMarkdown('Intro\n\n```js\nlet a = 1;\nlet b = 2;');
		expect(blocks).toHaveLength(2);
		const fence = blocks[1];
		if (fence.kind !== 'code') throw new Error('expected code');
		expect(fence.lang).toBe('js');
		expect(fence.text).toBe('let a = 1;\nlet b = 2;');
	});

	test('fence without lang has no lang', () => {
		const blocks = parseMarkdown('```\nplain\n```');
		const fence = blocks[0];
		if (fence.kind !== 'code') throw new Error('expected code');
		expect(fence.lang).toBeUndefined();
		expect(fence.text).toBe('plain');
	});

	test('blockquote groups consecutive quoted lines', () => {
		const blocks = parseMarkdown('> quoted **text**\n> second line\n\nOutside');
		expect(blocks).toHaveLength(2);
		const quote = blocks[0];
		if (quote.kind !== 'quote') throw new Error('expected quote');
		expect(plainText(quote.spans)).toBe('quoted text\nsecond line');
		expect(blocks[1].kind).toBe('paragraph');
	});

	test('CRLF and CR normalize to the same parse as LF', () => {
		const lf = parseMarkdown('# Title\n\n- one\n- two');
		expect(parseMarkdown('# Title\r\n\r\n- one\r\n- two')).toEqual(lf);
		expect(parseMarkdown('# Title\r\r- one\r- two')).toEqual(lf);
	});

	test('blank lines split paragraphs', () => {
		const blocks = parseMarkdown('first para\n\nsecond para');
		expect(blocks).toHaveLength(2);
		expect(plainText(spansOf(blocks[0]))).toBe('first para');
		expect(plainText(spansOf(blocks[1]))).toBe('second para');
	});

	test('empty and whitespace-only input parses to no blocks', () => {
		expect(parseMarkdown('')).toEqual([]);
		expect(parseMarkdown('   \n\n\t \n')).toEqual([]);
	});
});
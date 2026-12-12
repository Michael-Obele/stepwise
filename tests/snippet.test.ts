import { describe, expect, test } from 'bun:test';
import { buildAssembledCode, buildFillCode } from '../src/lib/runner/snippet';

describe('buildFillCode', () => {
	const blanks = [
		{ id: 'blank1', choices: ['5', '6'] },
		{ id: 'blank2', choices: ['"a"', '"b"'] },
	];

	test('substitutes each marker with the chosen choice text', () => {
		const code = 'x = {{blank1}}\ny = {{blank2}}';
		expect(buildFillCode(code, blanks, { blank1: 1, blank2: 0 })).toBe('x = 6\ny = "a"');
	});

	test('replaces a repeated marker everywhere', () => {
		expect(buildFillCode('{{blank1}} + {{blank1}}', blanks, { blank1: 0 })).toBe('5 + 5');
	});

	test('leaves unanswered markers unchanged', () => {
		expect(buildFillCode('x = {{blank1}}', blanks, {})).toBe('x = {{blank1}}');
		expect(buildFillCode('x = {{blank1}}', blanks, { blank1: undefined })).toBe('x = {{blank1}}');
	});

	test('leaves unknown markers and out-of-range picks unchanged', () => {
		expect(buildFillCode('{{nope}} {{blank1}}', blanks, { blank1: 9 })).toBe('{{nope}} {{blank1}}');
	});

	test('wrong choices substitute too (runtime output is the lesson)', () => {
		expect(buildFillCode('fn {{blank1}}() {}', [{ id: 'blank1', choices: ['main', 'helper'] }], { blank1: 1 })).toBe(
			'fn helper() {}',
		);
	});
});

describe('buildAssembledCode', () => {
	const lines = [
		{ id: 'open', text: 'fn main() {' },
		{ id: 'print', text: '\tprintln!("hi");' },
		{ id: 'close', text: '}' },
		{ id: 'extra', text: '\tprintln!("extra");' },
	];

	test('joins placed lines in placed order, not tray order', () => {
		expect(buildAssembledCode(lines, ['close', 'open', 'print'])).toBe('}\nfn main() {\n\tprintln!("hi");');
	});

	test('excludes distractor ids even when placed', () => {
		expect(buildAssembledCode(lines, ['open', 'extra', 'print', 'close'], ['extra'])).toBe(
			'fn main() {\n\tprintln!("hi");\n}',
		);
	});

	test('skips unknown placed ids', () => {
		expect(buildAssembledCode(lines, ['open', 'ghost', 'close'])).toBe('fn main() {\n}');
	});

	test('empty placed list yields empty code', () => {
		expect(buildAssembledCode(lines, [])).toBe('');
	});
});

import { describe, expect, test } from 'bun:test';
import { extractRustErrorCodes } from '../src/lib/runner/errorcodes';

describe('extractRustErrorCodes', () => {
	test('extracts a rustc code in error[E0308]: form', () => {
		expect(extractRustErrorCodes('error[E0308]: mismatched types')).toEqual(['E0308']);
	});

	test('dedupes repeated codes, preserving first-seen order', () => {
		expect(extractRustErrorCodes('error[E0308]: x\nerror[E0308]: y\nerror[E0432]: z')).toEqual(['E0308', 'E0432']);
	});

	test('preserves encounter order across multiple codes (no sorting)', () => {
		expect(extractRustErrorCodes('E0432 then E0308 then E0432')).toEqual(['E0432', 'E0308']);
	});

	test('no codes gives an empty array', () => {
		expect(extractRustErrorCodes('warning: unused variable\ntests failed')).toEqual([]);
		expect(extractRustErrorCodes('')).toEqual([]);
	});

	test('lowercase e0308 is ignored (rustc casing is uppercase only)', () => {
		expect(extractRustErrorCodes('error[e0308]: mismatched types')).toEqual([]);
		expect(extractRustErrorCodes('e0308 and E0308')).toEqual(['E0308']);
	});

	test('codes inside words do not match (word boundaries)', () => {
		expect(extractRustErrorCodes('XE0308 and AE0308: and E03080 and E0308abc')).toEqual([]);
	});

	test('codes at text boundaries match', () => {
		expect(extractRustErrorCodes('E0308')).toEqual(['E0308']);
		expect(extractRustErrorCodes('E0308:')).toEqual(['E0308']);
	});
});

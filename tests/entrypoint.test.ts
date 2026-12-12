import { describe, expect, test } from 'bun:test';
import { hasEntrypoint } from '../src/lib/runner/entrypoint';

describe('hasEntrypoint rust', () => {
	test('pub fn only (library code, no main) is false', () => {
		expect(hasEntrypoint('rust', 'pub fn add(a: i32, b: i32) -> i32 { a + b }')).toBe(false);
	});

	test('fn main is true', () => {
		expect(hasEntrypoint('rust', 'fn main() { println!("hi"); }')).toBe(true);
		expect(hasEntrypoint('rust', 'pub fn add(a: i32, b: i32) -> i32 { a + b }\nfn main() {}')).toBe(true);
	});

	test('lang case is normalized', () => {
		expect(hasEntrypoint('Rust', 'fn main() {}')).toBe(true);
		expect(hasEntrypoint('RUST', 'pub fn add() {}')).toBe(false);
	});
});

describe('hasEntrypoint go', () => {
	test('package main without func main is false', () => {
		expect(hasEntrypoint('go', 'package main\n\nfunc add(a, b int) int { return a + b }')).toBe(false);
	});

	test('func main is true', () => {
		expect(hasEntrypoint('go', 'package main\n\nfunc main() {}')).toBe(true);
	});
});

describe('hasEntrypoint dart', () => {
	test('void main is true', () => {
		expect(hasEntrypoint('dart', "void main() { print('hi'); }")).toBe(true);
	});

	test('bare main( at line start is true', () => {
		expect(hasEntrypoint('dart', "main() {\n\tprint('hi');\n}")).toBe(true);
	});

	test('domain( does not false-positive', () => {
		expect(hasEntrypoint('dart', 'void domain() {}')).toBe(false);
		expect(hasEntrypoint('dart', 'domain() {}')).toBe(false);
	});
});

describe('hasEntrypoint python and unknown langs', () => {
	test('python defs only is true', () => {
		expect(hasEntrypoint('python', 'def add(a, b):\n\treturn a + b')).toBe(true);
	});

	test('unknown lang is true', () => {
		expect(hasEntrypoint('haskell', 'main = putStrLn "hi"')).toBe(true);
		expect(hasEntrypoint('javascript', 'function add(a, b) { return a + b; }')).toBe(true);
	});
});

describe('hasEntrypoint empty code', () => {
	test('empty code is false for rust, go, and dart', () => {
		expect(hasEntrypoint('rust', '')).toBe(false);
		expect(hasEntrypoint('go', '')).toBe(false);
		expect(hasEntrypoint('dart', '')).toBe(false);
	});

	test('empty code is true for python and unknown langs', () => {
		expect(hasEntrypoint('python', '')).toBe(true);
		expect(hasEntrypoint('haskell', '')).toBe(true);
	});
});

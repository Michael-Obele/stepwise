import { describe, expect, test } from 'bun:test';
import { buildFixPrompt, FIX_PROMPT_CODE_CAP, FIX_PROMPT_ERROR_CAP } from '../src/lib/content/fixprompt';

describe('buildFixPrompt', () => {
	test('caps are 4000 characters', () => {
		expect(FIX_PROMPT_CODE_CAP).toBe(4000);
		expect(FIX_PROMPT_ERROR_CAP).toBe(4000);
	});

	test('contains title, track, step type, code and error sections', () => {
		const prompt = buildFixPrompt({
			title: 'Vectors and ownership',
			trackId: 'rust',
			stepType: 'edit',
			code: 'let x: i32 = "hi";',
			errorText: 'error[E0308]: mismatched types',
			lessonUrl: '/learn/rust/01-vectors'
		});
		expect(prompt.startsWith('Fix this Stepwise lesson')).toBe(true);
		expect(prompt).toContain('LESSON');
		expect(prompt).toContain('Vectors and ownership');
		expect(prompt).toContain('rust');
		expect(prompt).toContain('edit');
		expect(prompt).toContain('/learn/rust/01-vectors');
		expect(prompt).toContain('CODE');
		expect(prompt).toContain('let x: i32 = "hi";');
		expect(prompt).toContain('ERROR OUTPUT');
		expect(prompt).toContain('error[E0308]: mismatched types');
	});

	test('truncates code over the cap with a marker and bounded length', () => {
		const prompt = buildFixPrompt({
			title: 'Big lesson',
			trackId: 'rust',
			stepType: 'edit',
			code: 'a'.repeat(5000),
			errorText: 'boom'
		});
		expect(prompt).toContain('[truncated]');
		expect(prompt.length).toBeLessThan(5000 + 1000);
		// The full 5000-char code must not survive intact.
		expect(prompt).not.toContain('a'.repeat(5000));
		expect(prompt).toContain('a'.repeat(4000));
	});

	test('truncates error output over the cap with a marker', () => {
		const prompt = buildFixPrompt({
			title: 'Big lesson',
			trackId: 'rust',
			stepType: 'run',
			code: 'fn main() {}',
			errorText: 'e'.repeat(5000)
		});
		expect(prompt).toContain('[truncated]');
		expect(prompt).not.toContain('e'.repeat(5000));
		expect(prompt).toContain('e'.repeat(4000));
	});

	test('instructions require only the corrected lesson object with its id unchanged', () => {
		const prompt = buildFixPrompt({
			title: 'T',
			trackId: 'go',
			stepType: 'edit',
			code: 'x',
			errorText: 'y'
		});
		expect(prompt).toContain('INSTRUCTIONS');
		expect(prompt).toContain('ONLY the one corrected lesson JSON object');
		expect(prompt).toContain('(no envelope)');
		expect(prompt).not.toContain('stepwise-add');
		expect(prompt).not.toContain('stepwise-pack');
		expect(prompt).toContain('keeping its existing id unchanged');
		expect(prompt).toContain('updates that lesson file in place');
		expect(prompt).toContain('Repair the failing step only');
		expect(prompt).not.toContain('"kind": "stepwise-add"');
		expect(prompt).not.toContain('containing the corrected lesson in its module');
		expect(prompt.toLowerCase()).toContain('starter');
		expect(prompt).toContain('fail');
		expect(prompt).toContain('solution');
		expect(prompt).toContain('pass');
	});

	test('builder adds no token or secret fields of its own', () => {
		// The builder receives no tokens by design; with ordinary lesson
		// inputs the prompt itself must not mention tokens or secrets.
		// (Error text is passed through verbatim and is not scrubbed.)
		const prompt = buildFixPrompt({
			title: 'T',
			trackId: 'go',
			stepType: 'edit',
			code: 'x',
			errorText: 'y'
		});
		expect(prompt.toLowerCase()).not.toContain('token');
		expect(prompt.toLowerCase()).not.toContain('secret');
	});

	test('does not add a lesson line when no url is given', () => {
		const prompt = buildFixPrompt({
			title: 'T',
			trackId: 'go',
			stepType: 'fill',
			code: 'x',
			errorText: 'y'
		});
		expect(prompt).not.toContain('Lesson: /');
	});
});
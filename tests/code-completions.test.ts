import { describe, expect, test } from 'bun:test';
import { EditorState, type Transaction } from '@codemirror/state';
import { buildCompletions, completionsForLang, docWords } from '../src/lib/components/player/codeCompletions';

function labels(options: readonly { label: string }[]): string[] {
	return options.map((option) => option.label);
}

describe('curated language completions', () => {
	test('includes expected keywords, builtins, methods and types per track language', () => {
		const python = completionsForLang('python');
		expect(labels(python)).toContain('append');
		expect(labels(python)).toContain('len');
		expect(labels(python)).toContain('print');
		expect(python.find((c) => c.label === 'def')?.type).toBe('keyword');

		const go = labels(completionsForLang('go'));
		expect(go).toContain('Println');
		expect(go).toContain('append');
		expect(go).toContain('package');

		const rust = completionsForLang('rust');
		expect(labels(rust)).toContain('push');
		expect(labels(rust)).toContain('println!');
		expect(rust.find((c) => c.label === 'Vec')?.type).toBe('type');

		const dart = labels(completionsForLang('dart'));
		expect(dart).toContain('add');
		expect(dart).toContain('toList');
	});

	test('normalizes language suffixes like languageFor', () => {
		expect(labels(completionsForLang('Rust-run'))).toEqual(labels(completionsForLang('rust')));
		expect(labels(completionsForLang('dart-test'))).toEqual(labels(completionsForLang('dart')));
	});

	test('returns no curated entries for unknown or empty languages', () => {
		expect(completionsForLang('cobol')).toEqual([]);
		expect(completionsForLang('')).toEqual([]);
	});
});

describe('document word completions', () => {
	test('classifies calls as functions and bare identifiers as variables', () => {
		const words = docWords('let foo = 1; foo(bar); bar;');
		expect(words).toEqual([
			{ label: 'let', type: 'variable' },
			{ label: 'foo', type: 'function' },
			{ label: 'bar', type: 'variable' }
		]);
	});

	test('deduplicates repeated identifiers', () => {
		expect(docWords('alpha beta alpha')).toEqual([
			{ label: 'alpha', type: 'variable' },
			{ label: 'beta', type: 'variable' }
		]);
	});
});

describe('buildCompletions', () => {
	test('merges document words with curated entries without duplicating curated labels', () => {
		const options = buildCompletions('rust', 'let mut totals = vec![]; totals.pu; push(1);');
		const labelsList = labels(options);
		expect(labelsList).toContain('totals');
		expect(labelsList.filter((label) => label === 'push')).toHaveLength(1);
	});

	test('curated entry wins dedup when the document also uses the same label', () => {
		for (const doc of ['push(1);', 'let push = 1;']) {
			const pushes = buildCompletions('rust', doc).filter((c) => c.label === 'push');
			expect(pushes, doc).toHaveLength(1);
			expect(typeof pushes[0]?.apply, doc).toBe('function');
		}
	});

	test('returns document words for languages without curated lists', () => {
		for (const lang of ['cobol', '']) {
			expect(labels(buildCompletions(lang, 'foo(bar); baz;'))).toEqual(['foo', 'bar', 'baz']);
		}
	});

	test('applies callable curated entries as name() with the cursor inside', () => {
		const doc = 'totals.pu';
		const state = EditorState.create({ doc });
		const push = buildCompletions('rust', doc).find((c) => c.label === 'push');
		expect(typeof push?.apply).toBe('function');
		let updated = state;
		const view = {
			state,
			dispatch(tr: Transaction) {
				updated = tr.state;
			}
		};
		(push?.apply as (view: unknown, completion: unknown, from: number, to: number) => void)(
			view,
			push,
			7,
			9
		);
		expect(updated.doc.toString()).toBe('totals.push()');
		expect(updated.selection.main.from).toBe(updated.doc.length - 1);
	});

	test('inserts rust macros as macro!() and leaves keywords and properties plain', () => {
		const options = buildCompletions('rust', '');
		const println = options.find((c) => c.label === 'println!');
		expect(typeof println?.apply).toBe('function');
		expect(options.find((c) => c.label === 'fn')?.apply).toBeUndefined();
		expect(buildCompletions('dart', '').find((c) => c.label === 'length')?.apply).toBeUndefined();
	});
});

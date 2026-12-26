import { snippetCompletion, type Completion } from '@codemirror/autocomplete';

function entries(words: string[], type: string, detail?: string): Completion[] {
	return words.map((label) => (detail ? { label, type, detail } : { label, type }));
}

const python: Completion[] = [
	...entries(
		[
			'def',
			'class',
			'return',
			'if',
			'elif',
			'else',
			'for',
			'while',
			'import',
			'from',
			'in',
			'not',
			'and',
			'or',
			'is',
			'None',
			'True',
			'False',
			'try',
			'except',
			'finally',
			'with',
			'lambda',
			'pass'
		],
		'keyword'
	),
	...entries(
		[
			'print',
			'len',
			'range',
			'str',
			'int',
			'float',
			'bool',
			'list',
			'dict',
			'set',
			'tuple',
			'input',
			'type',
			'isinstance',
			'enumerate',
			'zip',
			'sorted',
			'reversed',
			'sum',
			'min',
			'max',
			'abs',
			'open'
		],
		'function'
	),
	...entries(
		[
			'append',
			'extend',
			'insert',
			'pop',
			'remove',
			'keys',
			'values',
			'items',
			'get',
			'join',
			'split',
			'strip',
			'upper',
			'lower',
			'format',
			'replace',
			'index',
			'count'
		],
		'function'
	)
];

const go: Completion[] = [
	...entries(
		[
			'package',
			'import',
			'func',
			'var',
			'const',
			'type',
			'struct',
			'interface',
			'map',
			'chan',
			'go',
			'defer',
			'select',
			'if',
			'else',
			'for',
			'range',
			'return',
			'break',
			'continue'
		],
		'keyword'
	),
	...entries(['len', 'cap', 'append', 'make', 'new', 'copy', 'delete', 'panic', 'recover', 'print', 'println'], 'function'),
	...entries(['Println', 'Printf', 'Print', 'Sprintf', 'Errorf'], 'function', 'fmt'),
	...entries(['int', 'string', 'bool', 'float64', 'byte', 'rune', 'error'], 'type')
];

const rust: Completion[] = [
	...entries(
		[
			'fn',
			'let',
			'mut',
			'struct',
			'enum',
			'impl',
			'trait',
			'pub',
			'use',
			'mod',
			'if',
			'else',
			'for',
			'while',
			'loop',
			'match',
			'return',
			'ref',
			'move',
			'const',
			'static',
			'type'
		],
		'keyword'
	),
	...entries(['println!', 'print!', 'format!', 'vec!', 'panic!', 'eprintln!'], 'function'),
	...entries(
		[
			'push',
			'pop',
			'insert',
			'remove',
			'len',
			'iter',
			'map',
			'filter',
			'fold',
			'collect',
			'unwrap',
			'expect',
			'clone',
			'to_string',
			'trim',
			'split',
			'join',
			'contains',
			'get'
		],
		'function'
	),
	...entries(['String', 'Vec', 'Option', 'Some', 'None', 'Result', 'Ok', 'Err', 'Box', 'HashMap'], 'type')
];

const dart: Completion[] = [
	...entries(
		[
			'var',
			'final',
			'const',
			'if',
			'else',
			'for',
			'while',
			'return',
			'class',
			'import',
			'void',
			'this',
			'null',
			'true',
			'false',
			'new'
		],
		'keyword'
	),
	...entries(['print'], 'function'),
	...entries(
		[
			'add',
			'addAll',
			'remove',
			'removeAt',
			'clear',
			'contains',
			'indexOf',
			'map',
			'where',
			'fold',
			'toList',
			'join',
			'split',
			'substring',
			'trim',
			'toUpperCase',
			'toLowerCase',
			'replaceAll'
		],
		'function'
	),
	{ label: 'length', type: 'property' },
	...entries(['String', 'int', 'double', 'bool', 'List', 'Map', 'Set', 'dynamic'], 'type')
];

const curatedByLang: Record<string, Completion[]> = { python, go, rust, dart };
const curatedCache = new Map<string, { options: Completion[]; labels: Set<string> }>();

function normalizeLang(raw: string): string {
	return raw.trim().toLowerCase().replace(/-(run|test)$/, '');
}

function curatedFor(lang: string): { options: Completion[]; labels: Set<string> } {
	const key = normalizeLang(lang);
	let cached = curatedCache.get(key);
	if (!cached) {
		const labels = new Set<string>();
		const options = (curatedByLang[key] ?? []).map((entry) => {
			labels.add(entry.label);
			return entry.type === 'function' ? snippetCompletion(`${entry.label}(\${0})`, entry) : entry;
		});
		cached = { options, labels };
		curatedCache.set(key, cached);
	}
	return cached;
}

export function completionsForLang(lang: string): Completion[] {
	return curatedByLang[normalizeLang(lang)] ?? [];
}

export function docWords(text: string): Completion[] {
	const seen = new Set<string>();
	const calls = new Set<string>();
	for (const match of text.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)) {
		const label = match[0];
		seen.add(label);
		if (text[(match.index ?? 0) + label.length] === '(') calls.add(label);
	}
	return Array.from(seen, (label) => ({ label, type: calls.has(label) ? 'function' : 'variable' }));
}

export function buildCompletions(lang: string, docText: string): Completion[] {
	const curated = curatedFor(lang);
	const options = [...curated.options];
	for (const word of docWords(docText)) {
		if (curated.labels.has(word.label)) continue;
		options.push(word);
	}
	return options;
}

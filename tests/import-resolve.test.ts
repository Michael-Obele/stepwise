import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
	extractJsonObject,
	parseSingleModulePaste,
	resolveImport,
	type PasteCatalog,
	type PasteCatalogModuleFile,
	type PasteCatalogTrackFile
} from '../src/lib/content/pack';

function lesson(id: string, over: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		schema: 1,
		id,
		title: 'Lesson ' + id,
		concept: 'hello',
		prerequisites: [],
		minutes: 5,
		sources: ['https://docs.python.org/3/tutorial/introduction.html'],
		steps: [
			{ type: 'say', say: 'Say something plain.' },
			{
				type: 'showCode',
				lang: 'python',
				code: 'print("hi")',
				expectedOutput: 'hi',
				focus: [{ lines: [1, 1], note: 'Print hi.' }],
				say: 'Read the line.'
			},
			{
				type: 'predict',
				lang: 'python',
				code: 'print("hi")',
				question: 'What prints?',
				choices: ['hi', 'bye'],
				answerIndex: 0,
				whyChosen: 'It prints hi.',
				whyOthers: ['bye is not printed.'],
				say: 'Predict it.'
			},
			{
				type: 'fill',
				code: 'print("{{blank1}}")',
				expectedOutput: 'hi',
				blanks: [{ id: 'blank1', choices: ['hi', 'bye'], answerIndex: 0, why: 'hi is printed.' }],
				say: 'Fill it in.'
			},
			{
				type: 'recap',
				say: 'Wrap up.',
				bullets: ['One fact.', 'Two facts.', 'Three facts.'],
				nextConcept: null
			}
		],
		...over
	};
}

const pythonBasicsModule: PasteCatalogModuleFile = {
	schema: 1,
	id: '01-basics',
	title: 'Python Basics',
	outcome: 'Python basics outcome.',
	concepts: [
		{ id: 'hello', title: 'Hello', prerequisites: [] },
		{ id: 'vars', title: 'Vars', prerequisites: ['hello'] }
	],
	lessons: ['01-hello', '02-vars', '03-more']
};

const goBasicsModule: PasteCatalogModuleFile = {
	schema: 1,
	id: '01-basics',
	title: 'Go Basics',
	outcome: 'Go basics outcome.',
	concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
	lessons: ['01-hello']
};

const pythonLoopingModule: PasteCatalogModuleFile = {
	schema: 1,
	id: '02-looping',
	title: 'Python Looping',
	outcome: 'Python looping outcome.',
	concepts: [{ id: 'loops', title: 'Loops', prerequisites: [] }],
	lessons: ['01-for', '02-while']
};

const pythonTrackFile: PasteCatalogTrackFile = {
	schema: 1,
	id: 'python',
	title: 'Python',
	languageVersion: 'Python 3.12.3',
	profile: 'python-run',
	modules: ['01-basics', '02-looping']
};

const goTrackFile: PasteCatalogTrackFile = {
	schema: 1,
	id: 'go',
	title: 'Go',
	languageVersion: 'go1.25.4',
	profile: 'go-run',
	modules: ['01-basics']
};

const catalog: PasteCatalog = {
	lessons: [
		{ trackId: 'python', moduleId: '01-basics', lessonId: '01-hello', conceptId: 'hello' },
		{ trackId: 'python', moduleId: '01-basics', lessonId: '02-vars', conceptId: 'vars' },
		{ trackId: 'python', moduleId: '01-basics', lessonId: '03-more', conceptId: 'hello' },
		{ trackId: 'go', moduleId: '01-basics', lessonId: '01-hello', conceptId: 'hello' },
		{ trackId: 'python', moduleId: '02-looping', lessonId: '01-for', conceptId: 'loops' },
		{ trackId: 'python', moduleId: '02-looping', lessonId: '02-while', conceptId: 'loops' }
	],
	modules: [
		{
			trackId: 'python',
			moduleId: '01-basics',
			conceptIds: ['hello', 'vars'],
			lessonIds: ['01-hello', '02-vars', '03-more'],
			module: pythonBasicsModule
		},
		{
			trackId: 'go',
			moduleId: '01-basics',
			conceptIds: ['hello'],
			lessonIds: ['01-hello'],
			module: goBasicsModule
		},
		{
			trackId: 'python',
			moduleId: '02-looping',
			conceptIds: ['loops'],
			lessonIds: ['01-for', '02-while'],
			module: pythonLoopingModule
		}
	],
	tracks: [
		{ trackId: 'python', moduleIds: ['01-basics', '02-looping'], trackFile: pythonTrackFile },
		{ trackId: 'go', moduleIds: ['01-basics'], trackFile: goTrackFile }
	]
};

function fileByPath(files: Array<{ path: string; content: string }>, path: string) {
	const f = files.find((x) => x.path === path);
	if (!f) throw new Error('missing file ' + path + '; got ' + files.map((x) => x.path).join(', '));
	return f;
}

function addExistingNewModule() {
	return {
		kind: 'stepwise-add',
		schema: 1,
		track: 'python',
		modules: [
			{
				id: '05-functions-and-modules',
				title: 'Functions and modules',
				outcome: 'You can write and import your own functions.',
				concepts: [{ id: 'functions', title: 'Defining functions', prerequisites: [] }],
				lessons: [lesson('01-def', { concept: 'functions' })]
			}
		]
	};
}

describe('extractJsonObject', () => {
	test('accepts raw, fenced, and prose-wrapped objects', () => {
		const obj = { kind: 'x', n: 1 };
		expect(extractJsonObject(JSON.stringify(obj))).toEqual({ ok: true, value: obj });
		expect(extractJsonObject('```json\n' + JSON.stringify(obj) + '\n```')).toEqual({
			ok: true,
			value: obj
		});
		expect(extractJsonObject('Here:\n```\n' + JSON.stringify(obj) + '\n```\nDone')).toEqual({
			ok: true,
			value: obj
		});
		expect(extractJsonObject('Sure! ' + JSON.stringify(obj) + ' Paste that.')).toEqual({
			ok: true,
			value: obj
		});
	});

	test('uses the first fenced block that parses to an object', () => {
		const text = '```json\n[1, 2]\n```\n```json\n{"a": 1}\n```';
		expect(extractJsonObject(text)).toEqual({ ok: true, value: { a: 1 } });
	});

	test('finds the object when a string value contains code fences', () => {
		const obj = { kind: 'x', readme: 'Install:\n```\ncurl example\n```\nDone {s}' };
		const text = 'Plan mentions {s} first.\n```json\n' + JSON.stringify(obj) + '\n```\nTrailing {notes} here.';
		expect(extractJsonObject(text)).toEqual({ ok: true, value: obj });
	});

	test('rejects non-objects and garbage', () => {
		const arr = extractJsonObject('[1, 2]');
		if (arr.ok) throw new Error('expected array rejection');
		expect(arr.error).toContain('not an object');
		const junk = extractJsonObject('no json here');
		if (junk.ok) throw new Error('expected junk rejection');
		expect(junk.error).toContain('No JSON object');
	});
});

describe('resolveImport stepwise-add existing track', () => {
	test('new module writes module, lessons, and updated track with appended id', () => {
		const r = resolveImport(JSON.stringify(addExistingNewModule()), catalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.files.map((f) => f.path)).toEqual([
			'python/modules/05-functions-and-modules/module.json',
			'python/modules/05-functions-and-modules/lessons/01-def.json',
			'python/track.json'
		]);
		const mod = JSON.parse(fileByPath(r.files, 'python/modules/05-functions-and-modules/module.json').content);
		expect(mod).toEqual({
			schema: 1,
			id: '05-functions-and-modules',
			title: 'Functions and modules',
			outcome: 'You can write and import your own functions.',
			concepts: [{ id: 'functions', title: 'Defining functions', prerequisites: [] }],
			lessons: ['01-def']
		});
		const track = JSON.parse(fileByPath(r.files, 'python/track.json').content);
		expect(track).toEqual({
			...pythonTrackFile,
			modules: ['01-basics', '02-looping', '05-functions-and-modules']
		});
		expect(JSON.parse(fileByPath(r.files, 'python/modules/05-functions-and-modules/lessons/01-def.json').content).id).toBe(
			'01-def'
		);
		expect(r.summary).toEqual({
			kind: 'new-module',
			trackId: 'python',
			trackTitle: 'Python',
			modules: [
				{
					id: '05-functions-and-modules',
					title: 'Functions and modules',
					lessonCount: 1,
					isNew: true
				}
			],
			fileCount: 3
		});
		for (const f of r.files) expect(f.content.endsWith('\n')).toBe(true);
	});

	test('existing module deep dive merges concepts and inserts after the concept last lesson', () => {
		const paste = {
			kind: 'stepwise-add',
			schema: 1,
			track: 'python',
			modules: [
				{
					id: '01-basics',
					concepts: [{ id: 'stats', title: 'Stats', prerequisites: ['vars'] }],
					lessons: [
						lesson('04-stats', { concept: 'stats' }),
						lesson('04-vars-deep', { concept: 'vars' })
					]
				}
			]
		};
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.files.map((f) => f.path).sort()).toEqual(
			[
				'python/modules/01-basics/lessons/04-stats.json',
				'python/modules/01-basics/lessons/04-vars-deep.json',
				'python/modules/01-basics/module.json'
			].sort()
		);
		expect(r.files.some((f) => f.path === 'python/track.json')).toBe(false);
		const mod = JSON.parse(fileByPath(r.files, 'python/modules/01-basics/module.json').content);
		expect(mod.title).toBe('Python Basics');
		expect(mod.outcome).toBe('Python basics outcome.');
		expect(mod.lessons).toEqual(['01-hello', '02-vars', '04-vars-deep', '03-more', '04-stats']);
		expect(mod.concepts).toEqual([
			{ id: 'hello', title: 'Hello', prerequisites: [] },
			{ id: 'vars', title: 'Vars', prerequisites: ['hello'] },
			{ id: 'stats', title: 'Stats', prerequisites: ['vars'] }
		]);
		expect(r.summary.kind).toBe('update-module');
		expect(r.summary.trackId).toBe('python');
		expect(r.summary.modules).toEqual([
			{ id: '01-basics', title: 'Python Basics', lessonCount: 2, isNew: false }
		]);
		expect(r.summary.fileCount).toBe(3);
	});

	test('provided title and same-id concept replace in place, unmentioned lessons stay', () => {
		const paste = {
			kind: 'stepwise-add',
			schema: 1,
			track: 'python',
			modules: [
				{
					id: '01-basics',
					title: 'Basics, revised',
					concepts: [{ id: 'vars', title: 'Variables', prerequisites: ['hello'] }],
					lessons: [lesson('04-vars-deep', { concept: 'vars' })]
				}
			]
		};
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (!r.ok) throw new Error(r.error);
		const mod = JSON.parse(fileByPath(r.files, 'python/modules/01-basics/module.json').content);
		expect(mod.title).toBe('Basics, revised');
		expect(mod.concepts).toEqual([
			{ id: 'hello', title: 'Hello', prerequisites: [] },
			{ id: 'vars', title: 'Variables', prerequisites: ['hello'] }
		]);
		expect(mod.lessons).toEqual(['01-hello', '02-vars', '04-vars-deep', '03-more']);
	});

	test('re-importing the same lesson id replaces it without duplicating', () => {
		const paste = {
			kind: 'stepwise-add',
			schema: 1,
			track: 'python',
			modules: [
				{
					id: '01-basics',
					lessons: [lesson('02-vars', { concept: 'vars', title: 'Vars, corrected' })]
				}
			]
		};
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (!r.ok) throw new Error(r.error);
		const mod = JSON.parse(fileByPath(r.files, 'python/modules/01-basics/module.json').content);
		expect(mod.lessons).toEqual(['01-hello', '02-vars', '03-more']);
		const les = JSON.parse(
			fileByPath(r.files, 'python/modules/01-basics/lessons/02-vars.json').content
		);
		expect(les.title).toBe('Vars, corrected');
		expect(r.files.length).toBe(2);
		expect(r.summary.kind).toBe('update-module');
	});

	test('lesson id from another module in the same track errors naming that module', () => {
		const paste = {
			kind: 'stepwise-add',
			schema: 1,
			track: 'python',
			modules: [
				{
					id: '01-basics',
					lessons: [lesson('01-for', { concept: 'hello' })]
				}
			]
		};
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (r.ok) throw new Error('expected other-module failure');
		expect(r.error).toContain('01-for');
		expect(r.error).toContain('02-looping');
	});

	test('lesson concept outside merged concepts errors', () => {
		const paste = {
			kind: 'stepwise-add',
			schema: 1,
			track: 'python',
			modules: [{ id: '01-basics', lessons: [lesson('04-x', { concept: 'nope' })] }]
		};
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (r.ok) throw new Error('expected concept failure');
		expect(r.error).toContain('nope');
		expect(r.error).toContain('merged');
	});

	test('unknown track id names the known tracks', () => {
		const paste = { ...addExistingNewModule(), track: 'cobol' };
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (r.ok) throw new Error('expected unknown-track failure');
		expect(r.error).toContain('cobol');
		expect(r.error).toContain('python');
		expect(r.error).toContain('go');
	});

	test('mixed new module and existing update writes track once at the end', () => {
		const mixed = addExistingNewModule();
		mixed.modules.push({
			id: '01-basics',
			lessons: [lesson('04-vars-deep', { concept: 'vars' })]
		} as never);
		const r = resolveImport(JSON.stringify(mixed), catalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.files.filter((f) => f.path === 'python/track.json').length).toBe(1);
		expect(r.files[r.files.length - 1].path).toBe('python/track.json');
		expect(r.summary.kind).toBe('new-module');
		expect(r.summary.modules.map((m) => m.isNew)).toEqual([true, false]);
	});
});

describe('resolveImport stepwise-add validation', () => {
	test('rejects wrong schema, duplicate modules, and duplicate lessons', () => {
		const badSchema = resolveImport(JSON.stringify({ ...addExistingNewModule(), schema: 2 }), catalog);
		if (badSchema.ok) throw new Error('expected schema failure');
		expect(badSchema.error).toContain('schema must be 1');

		const dupMod = addExistingNewModule();
		dupMod.modules.push(dupMod.modules[0]);
		const dupModResult = resolveImport(JSON.stringify(dupMod), catalog);
		if (dupModResult.ok) throw new Error('expected duplicate module failure');
		expect(dupModResult.error).toContain('duplicate module id "05-functions-and-modules"');

		const dupLesson = addExistingNewModule();
		dupLesson.modules[0].lessons.push(lesson('01-def', { concept: 'functions' }));
		const dupLessonResult = resolveImport(JSON.stringify(dupLesson), catalog);
		if (dupLessonResult.ok) throw new Error('expected duplicate lesson failure');
		expect(dupLessonResult.error).toContain('duplicate lesson id "01-def"');
	});

	test('rejects a module with zero lessons', () => {
		const paste = addExistingNewModule();
		paste.modules[0].lessons = [];
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (r.ok) throw new Error('expected zero-lesson failure');
		expect(r.error).toBe('A module needs at least one lesson.');
	});

	test('rejects unknown fields at top, module, and new-track level', () => {
		const top = resolveImport(JSON.stringify({ ...addExistingNewModule(), bogus: 1 }), catalog);
		if (top.ok) throw new Error('expected unknown top field failure');
		expect(top.error).toContain('unknown field "bogus"');

		const modPaste = addExistingNewModule();
		(modPaste.modules[0] as Record<string, unknown>).bogus = 1;
		const modResult = resolveImport(JSON.stringify(modPaste), catalog);
		if (modResult.ok) throw new Error('expected unknown module field failure');
		expect(modResult.error).toContain('unknown field "bogus"');
	});

	test('rejects an oversized expanded lesson file naming the path', () => {
		const big = lesson('01-big', {
			steps: [
				{ type: 'say', say: 'Read.' },
				{
					type: 'showCode',
					lang: 'python',
					code: 'x = "' + 'a'.repeat(1024 * 1024 + 100) + '"\nprint(x)',
					expectedOutput: 'x',
					focus: [{ lines: [1, 1], note: 'Big.' }],
					say: 'Read the big line.'
				},
				{
					type: 'predict',
					lang: 'python',
					code: 'print("hi")',
					question: 'What prints?',
					choices: ['hi', 'bye'],
					answerIndex: 0,
					whyChosen: 'hi.',
					whyOthers: ['no.'],
					say: 'Predict.'
				},
				{
					type: 'fill',
					code: 'print("{{blank1}}")',
					expectedOutput: 'hi',
					blanks: [{ id: 'blank1', choices: ['hi', 'bye'], answerIndex: 0, why: 'hi.' }],
					say: 'Fill.'
				},
				{ type: 'recap', say: 'Done.', bullets: ['a', 'b', 'c'], nextConcept: null }
			]
		});
		const paste = {
			kind: 'stepwise-add',
			schema: 1,
			track: 'python',
			modules: [
				{
					id: '09-big',
					title: 'Big',
					outcome: 'Big outcome.',
					concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
					lessons: [big]
				}
			]
		};
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (r.ok) throw new Error('expected cap failure');
		expect(r.error).toContain('01-big.json');
		expect(r.error).toContain('Import file');
		expect(r.error).toContain('over 1 MB');
	});
});

describe('resolveImport stepwise-add new track', () => {
	function newTrackPaste(over: Record<string, unknown> = {}) {
		return {
			kind: 'stepwise-add',
			schema: 1,
			track: {
				id: 'zig',
				title: 'Zig',
				languageVersion: '0.14.0',
				profile: 'zig-run',
				readme: '# Zig\nInstall Zig from ziglang.org.\n',
				...over
			},
			modules: [
				{
					id: '01-basics',
					title: 'Basics',
					outcome: 'You can run a first Zig program.',
					concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
					lessons: [lesson('01-hello')]
				}
			]
		};
	}

	test('derives track.json, writes README, and summarizes as new-track', () => {
		const r = resolveImport(JSON.stringify(newTrackPaste()), catalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.files.map((f) => f.path)).toEqual([
			'zig/track.json',
			'zig/README.md',
			'zig/modules/01-basics/module.json',
			'zig/modules/01-basics/lessons/01-hello.json'
		]);
		const track = JSON.parse(fileByPath(r.files, 'zig/track.json').content);
		expect(track).toEqual({
			schema: 1,
			id: 'zig',
			title: 'Zig',
			languageVersion: '0.14.0',
			profile: 'zig-run',
			modules: ['01-basics']
		});
		expect(fileByPath(r.files, 'zig/README.md').content).toBe('# Zig\nInstall Zig from ziglang.org.\n');
		const mod = JSON.parse(fileByPath(r.files, 'zig/modules/01-basics/module.json').content);
		expect(mod.lessons).toEqual(['01-hello']);
		expect(r.summary).toEqual({
			kind: 'new-track',
			trackId: 'zig',
			trackTitle: 'Zig',
			modules: [{ id: '01-basics', title: 'Basics', lessonCount: 1, isNew: true }],
			fileCount: 4
		});
	});

	test('without readme no README file is written', () => {
		const paste = newTrackPaste();
		delete (paste.track as Record<string, unknown>).readme;
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.files.some((f) => f.path.endsWith('README.md'))).toBe(false);
		expect(r.summary.fileCount).toBe(3);
	});

	test('rejects a track id that already exists and points at the string form', () => {
		const r = resolveImport(JSON.stringify(newTrackPaste({ id: 'python' })), catalog);
		if (r.ok) throw new Error('expected existing-track failure');
		expect(r.error).toContain('already exists');
		expect(r.error).toContain('"track": "python"');
	});

	test('rejects unknown track fields and an oversized readme', () => {
		const unk = resolveImport(JSON.stringify(newTrackPaste({ bogus: 1 })), catalog);
		if (unk.ok) throw new Error('expected unknown track field failure');
		expect(unk.error).toContain('unknown field "bogus"');

		const big = resolveImport(
			JSON.stringify(newTrackPaste({ readme: 'x'.repeat(200 * 1024 + 1) })),
			catalog
		);
		if (big.ok) throw new Error('expected readme cap failure');
		expect(big.error).toContain('200 KB');
	});
});

describe('resolveImport legacy shapes', () => {
	const notStepwise =
		'That JSON is not a Stepwise lesson, module, or new track. Copy the prompt from Setup and ask the AI again.';

	test('accepts stepwise-add in a fenced block and wrapped in prose', () => {
		const json = JSON.stringify(addExistingNewModule());
		const fenced = resolveImport('Here is the module.\n```json\n' + json + '\n```\nPaste it in.', catalog);
		if (!fenced.ok) throw new Error(fenced.error);
		expect(fenced.summary.kind).toBe('new-module');

		const prose = resolveImport('Sure, here it is: ' + json + ' That is the whole paste.', catalog);
		if (!prose.ok) throw new Error(prose.error);
		expect(prose.summary.trackId).toBe('python');
	});

	test('single lesson paste summarizes as update-lessons', () => {
		const r = resolveImport(JSON.stringify(lesson('01-for', { concept: 'loops' })), catalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.summary).toEqual({
			kind: 'update-lessons',
			trackId: 'python',
			trackTitle: 'Python',
			modules: [{ id: '02-looping', title: 'Python Looping', lessonCount: 1, isNew: false }],
			fileCount: 1
		});
		expect(r.files[0].path).toBe('python/modules/02-looping/lessons/01-for.json');
	});

	test('legacy stepwise-pack summarizes from the paste and files', () => {
		const pack = {
			kind: 'stepwise-pack',
			schema: 1,
			track: pythonTrackFile,
			modules: [
				{
					schema: 1,
					id: '01-basics',
					title: 'Python Basics',
					outcome: 'Python basics outcome.',
					concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
					lessons: [lesson('01-hello')]
				}
			]
		};
		const r = resolveImport(JSON.stringify(pack), catalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.summary.kind).toBe('update-module');
		expect(r.summary.trackId).toBe('python');
		expect(r.summary.modules).toEqual([
			{ id: '01-basics', title: 'Python Basics', lessonCount: 1, isNew: false }
		]);
		expect(r.summary.fileCount).toBe(r.files.length);
		expect(r.files.map((f) => f.path)).toContain('python/track.json');
	});

	test('legacy pack for a new track summarizes as new-track', () => {
		const pack = {
			kind: 'stepwise-pack',
			schema: 1,
			track: {
				schema: 1,
				id: 'zig',
				title: 'Zig',
				languageVersion: '0.14.0',
				profile: 'zig-run',
				modules: ['01-basics']
			},
			modules: [
				{
					schema: 1,
					id: '01-basics',
					title: 'Basics',
					outcome: 'Basics outcome.',
					concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
					lessons: [lesson('01-hello')]
				}
			]
		};
		const r = resolveImport(JSON.stringify(pack), catalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.summary.kind).toBe('new-track');
		expect(r.summary.trackTitle).toBe('Zig');
		expect(r.summary.modules[0].isNew).toBe(true);
	});

	test('single module with a track hint resolves that track and strips the hint', () => {
		const paste = {
			track: 'go',
			schema: 1,
			id: '01-basics',
			title: 'Go Basics, revised',
			outcome: 'Go basics outcome.',
			concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
			lessons: ['01-hello']
		};
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.summary).toEqual({
			kind: 'update-module',
			trackId: 'go',
			trackTitle: 'Go',
			modules: [{ id: '01-basics', title: 'Go Basics, revised', lessonCount: 1, isNew: false }],
			fileCount: 1
		});
		const written = JSON.parse(r.files[0].content);
		expect(written.title).toBe('Go Basics, revised');
		expect('track' in written).toBe(false);

		const direct = parseSingleModulePaste(JSON.stringify(paste), catalog);
		if (!direct.ok) throw new Error(direct.error);
		expect(direct.files[0].path).toBe('go/modules/01-basics/module.json');
		expect('track' in JSON.parse(direct.files[0].content)).toBe(false);
	});

	test('single new module object summarizes as new-module', () => {
		const paste = {
			schema: 1,
			id: '09-new-module',
			title: 'New Module',
			outcome: 'New module outcome.',
			concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
			lessons: [lesson('01-new-hello')]
		};
		const r = resolveImport(JSON.stringify({ track: 'go', ...paste }), catalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.summary.kind).toBe('new-module');
		expect(r.summary.trackId).toBe('go');
		expect(r.summary.modules).toEqual([
			{ id: '09-new-module', title: 'New Module', lessonCount: 1, isNew: true }
		]);
		expect(r.files.map((f) => f.path)).toContain('go/track.json');
	});

	test('garbage and unknown objects get the plain error', () => {
		for (const text of ['hello there, no json at all', '42', JSON.stringify({ hello: 1 })]) {
			const r = resolveImport(text, catalog);
			if (r.ok) throw new Error('expected failure for: ' + text);
			expect(r.error).toBe(notStepwise);
		}
	});
});
describe('resolveImport duplicate concepts', () => {
	test('rejects duplicate concept ids in a new module', () => {
		const paste = addExistingNewModule();
		paste.modules[0].concepts.push({ id: 'functions', title: 'Again', prerequisites: [] });
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (r.ok) throw new Error('expected duplicate concept failure');
		expect(r.error).toContain('duplicate concept id "functions"');
	});

	test('rejects duplicate concept ids in an existing module merge paste', () => {
		const paste = {
			kind: 'stepwise-add',
			schema: 1,
			track: 'python',
			modules: [
				{
					id: '01-basics',
					concepts: [
						{ id: 'stats', title: 'Stats', prerequisites: ['vars'] },
						{ id: 'stats', title: 'Stats again', prerequisites: ['vars'] }
					],
					lessons: [lesson('04-stats', { concept: 'stats' })]
				}
			]
		};
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (r.ok) throw new Error('expected duplicate merge concept failure');
		expect(r.error).toContain('duplicate concept id "stats"');
	});

	test('rejects duplicate concept ids in a new track module', () => {
		const paste = {
			kind: 'stepwise-add',
			schema: 1,
			track: { id: 'zig', title: 'Zig', languageVersion: '0.14.0', profile: 'zig-run' },
			modules: [
				{
					id: '01-basics',
					title: 'Basics',
					outcome: 'Basics outcome.',
					concepts: [
						{ id: 'hello', title: 'Hello', prerequisites: [] },
						{ id: 'hello', title: 'Hello again', prerequisites: [] }
					],
					lessons: [lesson('01-hello')]
				}
			]
		};
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (r.ok) throw new Error('expected duplicate new-track concept failure');
		expect(r.error).toContain('duplicate concept id "hello"');
	});
});

describe('resolveImport legacy selections', () => {
	test('ambiguous lesson id needs a selection, then resolves with one', () => {
		const text = JSON.stringify(lesson('01-hello'));
		const noSel = resolveImport(text, catalog);
		if (noSel.ok) throw new Error('expected ambiguous lesson failure');
		expect(noSel.error).toContain('exists in');
		expect(noSel.error).toContain('python');
		expect(noSel.error).toContain('go');
		expect(noSel.error).not.toContain('above');

		const r = resolveImport(text, catalog, { selectedTrackId: 'go' });
		if (!r.ok) throw new Error(r.error);
		expect(r.files[0].path).toBe('go/modules/01-basics/lessons/01-hello.json');
		expect(r.summary.trackId).toBe('go');
		expect(r.summary.kind).toBe('update-lessons');
	});

	test('new lesson taught by several modules resolves with a module selection', () => {
		const text = JSON.stringify(lesson('09-new', { concept: 'hello' }));
		const noSel = resolveImport(text, catalog);
		if (noSel.ok) throw new Error('expected multi-module failure');
		expect(noSel.error).toContain('more than one module');
		expect(noSel.error).not.toContain('above');

		const r = resolveImport(text, catalog, {
			selectedTrackId: 'python',
			selectedModule: { trackId: 'python', moduleId: '01-basics' }
		});
		if (!r.ok) throw new Error(r.error);
		const mod = JSON.parse(fileByPath(r.files, 'python/modules/01-basics/module.json').content);
		expect(mod.lessons).toEqual(['01-hello', '02-vars', '03-more', '09-new']);
	});

	test('legacy module without a track hint needs a selection, then resolves with one', () => {
		const paste = {
			schema: 1,
			id: '01-basics',
			title: 'Go Basics, revised',
			outcome: 'Go basics outcome.',
			concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
			lessons: ['01-hello']
		};
		const noSel = resolveImport(JSON.stringify(paste), catalog);
		if (noSel.ok) throw new Error('expected ambiguous module failure');
		expect(noSel.error).toContain('exists in');
		expect(noSel.error).not.toContain('above');

		const r = resolveImport(JSON.stringify(paste), catalog, { selectedTrackId: 'go' });
		if (!r.ok) throw new Error(r.error);
		expect(r.summary.trackId).toBe('go');
		expect('track' in JSON.parse(r.files[0].content)).toBe(false);
	});

	test('explicit selection wins over the in-paste track hint', () => {
		const paste = {
			track: 'go',
			schema: 1,
			id: '01-basics',
			title: 'Basics, revised',
			outcome: 'Outcome.',
			concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
			lessons: ['01-hello']
		};
		const r = resolveImport(JSON.stringify(paste), catalog, { selectedTrackId: 'python' });
		if (!r.ok) throw new Error(r.error);
		expect(r.summary.trackId).toBe('python');
		expect(r.files[0].path).toBe('python/modules/01-basics/module.json');
	});
});

describe('prompt example', () => {
	test('the stepwise-add example follows the source and why-link rules and resolves', () => {
		const prompt = readFileSync(
			new URL('../static/prompts/build-stepwise-pack.md', import.meta.url),
			'utf8'
		);
		expect(prompt).toContain('- Ids: no duplicate module ids');
		expect(prompt).not.toContain('- Indices:');
		const m = prompt.match(/```json\n(\{[\s\S]*?\n\})\n```/);
		if (!m) throw new Error('prompt example block not found');
		const obj = JSON.parse(m[1]);
		const les = obj.modules[0].lessons[0];
		expect(les.sources.length).toBeGreaterThanOrEqual(2);
		expect(les.sources.length).toBeLessThanOrEqual(4);
		expect(les.sources).toContain('https://go.dev/tour/welcome/1');
		expect(les.sources).toContain('https://pkg.go.dev/fmt#Println');
		const linkUrl = (s: string): string => {
			const mm = s.match(/\((https:[^)]+)\)$/);
			if (!mm) throw new Error('field does not end with a source link: ' + s);
			return mm[1];
		};
		const predict = les.steps.find((s: { type: string }) => s.type === 'predict');
		const fill = les.steps.find((s: { type: string }) => s.type === 'fill');
		if (!predict || !fill) throw new Error('example lesson is missing predict or fill');
		expect(les.sources).toContain(linkUrl(predict.whyChosen));
		for (const why of predict.whyOthers) expect(les.sources).toContain(linkUrl(why));
		expect(les.sources).toContain(linkUrl(fill.blanks[0].why));

		const r = resolveImport(m[1], catalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.summary.trackId).toBe('go');
		expect(r.summary.kind).toBe('update-module');
	});
});

describe('resolveImport stepwise-add id safety and caps', () => {
	test('rejects path traversal ids in track, module, and lesson positions', () => {
		const badTrack = { ...addExistingNewModule(), track: '../evil' };
		const rt = resolveImport(JSON.stringify(badTrack), catalog);
		if (rt.ok) throw new Error('expected traversal track failure');
		expect(rt.error).toContain('not a known track');
		expect(rt.error).toContain('python');

		const badModule = addExistingNewModule();
		badModule.modules[0].id = '../evil';
		const rm = resolveImport(JSON.stringify(badModule), catalog);
		if (rm.ok) throw new Error('expected traversal module failure');
		expect(rm.error).toContain('kebab-case');

		const badLesson = addExistingNewModule();
		badLesson.modules[0].lessons = [lesson('../../evil', { concept: 'functions' })];
		const rl = resolveImport(JSON.stringify(badLesson), catalog);
		if (rl.ok) throw new Error('expected traversal lesson failure');
		expect(rl.error).toContain('kebab-case');
	});

	test('rejects __proto__ and other non-kebab ids', () => {
		const badModule = addExistingNewModule();
		badModule.modules[0].id = '__proto__';
		const rm = resolveImport(JSON.stringify(badModule), catalog);
		if (rm.ok) throw new Error('expected __proto__ module failure');
		expect(rm.error).toContain('kebab-case');

		const badLesson = addExistingNewModule();
		badLesson.modules[0].lessons = [lesson('__proto__', { concept: 'functions' })];
		const rl = resolveImport(JSON.stringify(badLesson), catalog);
		if (rl.ok) throw new Error('expected __proto__ lesson failure');
		expect(rl.error).toContain('kebab-case');

		const base = JSON.stringify(addExistingNewModule());
		const withProto = base.slice(0, -1) + ',"__proto__":{"polluted":true}}';
		const rp = resolveImport(withProto, catalog);
		if (rp.ok) throw new Error('expected top-level __proto__ failure');
		expect(rp.error).toContain('unknown field "__proto__"');
		expect(({} as Record<string, unknown>).polluted).toBeUndefined();
	});

	test('rejects a modules field inside the new-track object instead of ignoring it', () => {
		const paste = {
			kind: 'stepwise-add',
			schema: 1,
			track: {
				id: 'zig',
				title: 'Zig',
				languageVersion: '0.14.0',
				profile: 'zig-run',
				modules: ['01-basics']
			},
			modules: [
				{
					id: '01-basics',
					title: 'Basics',
					outcome: 'Basics outcome.',
					concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
					lessons: [lesson('01-hello')]
				}
			]
		};
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (r.ok) throw new Error('expected modules-field failure');
		expect(r.error).toContain('unknown field "modules"');
	});

	test('rejects a stepwise-add paste expanding past 1000 files', () => {
		const modules = Array.from({ length: 501 }, (_, i) => ({
			id: 'm' + i,
			title: 'Module ' + i,
			outcome: 'Outcome ' + i + '.',
			concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
			lessons: [lesson('01-a')]
		}));
		const paste = { kind: 'stepwise-add', schema: 1, track: 'python', modules };
		const r = resolveImport(JSON.stringify(paste), catalog);
		if (r.ok) throw new Error('expected file-cap failure');
		expect(r.error).toContain('Import expands to 1003 files');
		expect(r.error).toContain('1000-file limit');
		expect(r.error).not.toContain('Pack expands');
	});
});
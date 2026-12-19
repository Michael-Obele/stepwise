import { describe, expect, test } from 'bun:test';
import { expandPack, isPackJson, parsePack, parseSingleLessonPaste, parseSingleModulePaste, type PasteCatalog, type PasteCatalogModuleFile, type PasteCatalogTrackFile } from '../src/lib/content/pack';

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

function packModule(id: string, lessons: unknown[], over: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		schema: 1,
		id,
		title: 'Module ' + id,
		outcome: 'Learner can do the thing.',
		concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
		lessons,
		...over
	};
}

function fullPack(over: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		kind: 'stepwise-pack',
		schema: 1,
		track: {
			schema: 1,
			id: 'python',
			title: 'Python',
			languageVersion: 'Python 3.12.3',
			profile: 'python-run',
			modules: ['01-basics', '02-looping']
		},
		trackReadme: '# Python\nInstall Python from python.org.\n',
		modules: [
			packModule('01-basics', [lesson('01-hello')]),
			packModule('02-looping', [lesson('01-for'), lesson('02-while')])
		],
		...over
	};
}

function textOf(p: unknown): string {
	return typeof p === 'string' ? p : JSON.stringify(p);
}

function expectError(p: unknown, ...subs: string[]): string {
	const r = parsePack(textOf(p));
	if (r.ok) throw new Error('expected parse failure, got files: ' + r.files.map((f) => f.path).join(', '));
	for (const s of subs) expect(r.error).toContain(s);
	return r.error;
}

describe('isPackJson', () => {
	test('detects a pack and rejects lessons and junk', () => {
		expect(isPackJson(JSON.stringify(fullPack()))).toBe(true);
		expect(isPackJson(JSON.stringify(lesson('01-hello')))).toBe(false);
		expect(isPackJson('not json')).toBe(false);
		expect(isPackJson('')).toBe(false);
	});
});

describe('parsePack expansion', () => {
	test('full-track pack expands to track, readme, modules, and lessons in order', () => {
		const r = parsePack(JSON.stringify(fullPack()));
		if (!r.ok) throw new Error(r.error);
		expect(r.files.map((f) => f.path)).toEqual([
			'python/track.json',
			'python/README.md',
			'python/modules/01-basics/module.json',
			'python/modules/01-basics/lessons/01-hello.json',
			'python/modules/02-looping/module.json',
			'python/modules/02-looping/lessons/01-for.json',
			'python/modules/02-looping/lessons/02-while.json'
		]);
		const track = JSON.parse(r.files[0].content);
		expect(track.modules).toEqual(['01-basics', '02-looping']);
		expect(r.files[1].content).toBe('# Python\nInstall Python from python.org.\n');
		const mod = JSON.parse(r.files[4].content);
		expect(mod.lessons).toEqual(['01-for', '02-while']);
		expect(mod.concepts).toEqual([{ id: 'hello', title: 'Hello', prerequisites: [] }]);
		const les = JSON.parse(r.files[5].content);
		expect(les.id).toBe('01-for');
		for (const f of r.files) {
			if (f.path.endsWith('.json')) {
				expect(f.content.endsWith('\n')).toBe(true);
				expect(f.content).toContain('\n  "');
			}
		}
	});

	test('module-only pack with lessonIds keeps the full existing lessons list', () => {
		const pack = fullPack({
			modules: [
				packModule('01-basics', [lesson('04-deep')], {
					lessonIds: ['01-hello', '02-vars', '04-deep', '05-more']
				})
			]
		});
		const r = parsePack(JSON.stringify(pack));
		if (!r.ok) throw new Error(r.error);
		expect(r.files.map((f) => f.path)).toEqual([
			'python/track.json',
			'python/README.md',
			'python/modules/01-basics/module.json',
			'python/modules/01-basics/lessons/04-deep.json'
		]);
		const mod = JSON.parse(r.files[2].content);
		expect(mod.lessons).toEqual(['01-hello', '02-vars', '04-deep', '05-more']);
		expect('lessonIds' in mod).toBe(false);
	});

	test('without trackReadme no README file is written', () => {
		const pack = fullPack();
		delete pack.trackReadme;
		const r = parsePack(JSON.stringify(pack));
		if (!r.ok) throw new Error(r.error);
		expect(r.files.some((f) => f.path.endsWith('README.md'))).toBe(false);
		expect(r.files[1].path).toBe('python/modules/01-basics/module.json');
	});

	test('expandPack returns the same files and throws named errors', () => {
		const files = expandPack(fullPack());
		expect(files.map((f) => f.path)).toContain('python/track.json');
		expect(() => expandPack({ kind: 'nope' })).toThrow('stepwise-pack');
	});
});

describe('parsePack validation errors', () => {
	test('rejects invalid JSON', () => {
		expectError('{bad', 'not valid JSON');
	});

	test('rejects wrong kind', () => {
		expectError(fullPack({ kind: 'other' }), 'kind must be "stepwise-pack"');
	});

	test('rejects wrong schema', () => {
		expectError(fullPack({ schema: 2 }), 'schema must be 1');
	});

	test('rejects a track with a bad profile', () => {
		const pack = fullPack();
		(pack.track as Record<string, unknown>).profile = 'Python Run';
		expectError(pack, 'track', 'profile');
	});

	test('rejects a non-kebab track id', () => {
		const pack = fullPack();
		(pack.track as Record<string, unknown>).id = 'Python_Lang';
		expectError(pack, 'Python_Lang');
	});

	test('rejects a pack module missing from track.modules, naming it', () => {
		const pack = fullPack({
			modules: [packModule('09-missing', [lesson('01-x')])]
		});
		expectError(pack, '09-missing', 'track.modules');
	});

	test('rejects duplicate module ids in the pack', () => {
		const pack = fullPack({
			modules: [packModule('01-basics', [lesson('01-a')]), packModule('01-basics', [lesson('01-b')])]
		});
		expectError(pack, 'duplicate module id "01-basics"');
	});

	test('rejects duplicate module ids in track.modules', () => {
		const pack = fullPack();
		(pack.track as Record<string, unknown>).modules = ['01-basics', '01-basics'];
		expectError(pack, 'duplicate module id "01-basics"');
	});

	test('rejects duplicate lesson ids within a module, naming both', () => {
		const pack = fullPack({
			modules: [packModule('01-basics', [lesson('01-dup'), lesson('01-dup')])]
		});
		expectError(pack, '01-basics', '01-dup', 'duplicate lesson id');
	});

	test('rejects an invalid lesson, naming module and lesson index and id', () => {
		const bad = lesson('01-bad', { minutes: 0 });
		const pack = fullPack({ modules: [packModule('01-basics', [bad])] });
		expectError(pack, '01-basics', 'index 0', '01-bad', 'minutes');
	});

	test('rejects lessonIds that omit a lesson object, naming the lesson', () => {
		const pack = fullPack({
			modules: [packModule('01-basics', [lesson('04-deep')], { lessonIds: ['01-hello'] })]
		});
		expectError(pack, '01-basics', '04-deep', 'lessonIds');
	});

	test('rejects duplicate lessonIds', () => {
		const pack = fullPack({
			modules: [packModule('01-basics', [lesson('01-a')], { lessonIds: ['01-a', '01-a'] })]
		});
		expectError(pack, 'duplicate lesson id "01-a"');
	});

	test('rejects a module with a bad concept shape, naming the module', () => {
		const mod = packModule('01-basics', [lesson('01-a')], {
			concepts: [{ id: 'hello', prerequisites: [] }]
		});
		const pack = fullPack({ modules: [mod] });
		expectError(pack, '01-basics', 'concepts');
	});

	test('rejects an oversized trackReadme', () => {
		const pack = fullPack({ trackReadme: 'x'.repeat(200 * 1024 + 1) });
		expectError(pack, 'trackReadme', '200 KB');
	});
});

describe('parsePack caps', () => {
	test('rejects a pack expanding to more than 1000 files', () => {
		const modules: unknown[] = [];
		const trackModules: string[] = [];
		let n = 0;
		while (n < 1005) {
			const mid = String(Math.floor(n / 3) + 1).padStart(2, '0') + '-m' + Math.floor(n / 3);
			const lessons = [lesson('01-a'), lesson('02-b'), lesson('03-c')];
			modules.push(packModule(mid, lessons));
			trackModules.push(mid);
			n += 3;
		}
		const pack = fullPack({ modules, trackReadme: undefined });
		(pack.track as Record<string, unknown>).modules = trackModules;
		delete pack.trackReadme;
		expectError(pack, '1000-file limit');
	});

	test('rejects an expanded file over 1 MB, naming the path', () => {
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
		const pack = fullPack({ modules: [packModule('01-basics', [big])] });
		expectError(pack, '01-big.json', 'over 1 MB');
	});
});

describe('isPackJson on large pack text', () => {
	test('sniffs a valid pack padded past 4 MB and parsePack still accepts it', () => {
		const text = ' '.repeat(4 * 1024 * 1024 + 100) + JSON.stringify(fullPack());
		expect(text.length).toBeGreaterThan(4 * 1024 * 1024);
		expect(isPackJson(text)).toBe(true);
		const r = parsePack(text);
		if (!r.ok) throw new Error(r.error);
		expect(r.files.map((f) => f.path)).toContain('python/track.json');
	});
});

describe('expandPack caps', () => {
	test('throws the named cap error when the pack expands to more than 1000 files', () => {
		const modules: unknown[] = [];
		const trackModules: string[] = [];
		let n = 0;
		while (n < 1005) {
			const mid = String(Math.floor(n / 3) + 1).padStart(2, '0') + '-m' + Math.floor(n / 3);
			modules.push(packModule(mid, [lesson('01-a'), lesson('02-b'), lesson('03-c')]));
			trackModules.push(mid);
			n += 3;
		}
		const pack = fullPack({ modules });
		delete pack.trackReadme;
		(pack.track as Record<string, unknown>).modules = trackModules;
		expect(() => expandPack(pack)).toThrow('over the 1000-file limit');
	});

	test('throws naming the path when an expanded file is over 1 MB', () => {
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
		const pack = fullPack({ modules: [packModule('01-basics', [big])] });
		expect(() => expandPack(pack)).toThrow('01-big.json');
		expect(() => expandPack(pack)).toThrow('over 1 MB');
	});

	test('accepts a pack expanding to exactly 1000 files (boundary)', () => {
		const lessons = Array.from({ length: 998 }, (_, i) => lesson('l' + i));
		const pack = fullPack({ modules: [packModule('01-basics', lessons)] });
		delete pack.trackReadme;
		const files = expandPack(pack);
		expect(files.length).toBe(1000);
		const r = parsePack(JSON.stringify(pack));
		if (!r.ok) throw new Error(r.error);
		expect(r.files.length).toBe(1000);
	});
});

function moduleFile(id: string, over: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		schema: 1,
		id,
		title: 'Module ' + id,
		outcome: 'Learner can do the thing.',
		concepts: [{ id: 'hello', title: 'Hello', prerequisites: [] }],
		lessons: ['01-hello', '02-vars'],
		...over
	};
}

function newModulePaste(lessons: unknown[], over: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		schema: 1,
		id: '09-new-module',
		title: 'New Module',
		outcome: 'New module outcome.',
		concepts: [
			{ id: 'hello', title: 'Hello', prerequisites: [] },
			{ id: 'loops', title: 'Loops', prerequisites: ['hello'] }
		],
		lessons,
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

const pasteCatalog: PasteCatalog = {
	lessons: [
		{ trackId: 'python', moduleId: '01-basics', lessonId: '01-hello', conceptId: 'hello' },
		{ trackId: 'python', moduleId: '01-basics', lessonId: '02-vars', conceptId: 'vars' },
		{ trackId: 'python', moduleId: '01-basics', lessonId: '03-more', conceptId: 'hello' },
		{ trackId: 'go', moduleId: '01-basics', lessonId: '01-hello', conceptId: 'hello' },
		{ trackId: 'python', moduleId: '02-looping', lessonId: '01-for', conceptId: 'loops' },
		{ trackId: 'python', moduleId: '02-looping', lessonId: '02-while', conceptId: 'loops' }
	],
	modules: [
		{ trackId: 'python', moduleId: '01-basics', conceptIds: ['hello', 'vars'], lessonIds: ['01-hello', '02-vars', '03-more'], module: pythonBasicsModule },
		{ trackId: 'go', moduleId: '01-basics', conceptIds: ['hello'], lessonIds: ['01-hello'], module: goBasicsModule },
		{ trackId: 'python', moduleId: '02-looping', conceptIds: ['loops'], lessonIds: ['01-for', '02-while'], module: pythonLoopingModule }
	],
	tracks: [
		{ trackId: 'python', moduleIds: ['01-basics', '02-looping'], trackFile: pythonTrackFile },
		{ trackId: 'go', moduleIds: ['01-basics'], trackFile: goTrackFile }
	]
};

describe('parseSingleLessonPaste', () => {
	test('resolves a unique lesson id to its existing file path and content', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('01-for')), pasteCatalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.files.length).toBe(1);
		expect(r.files[0].path).toBe('python/modules/02-looping/lessons/01-for.json');
		expect(r.files[0].content).toBe(JSON.stringify(lesson('01-for'), null, 2) + '\n');
	});

	test('ambiguous lesson id without a selected track lists the tracks', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('01-hello')), pasteCatalog);
		if (r.ok) throw new Error('expected ambiguous failure, got ' + r.files[0].path);
		expect(r.error).toContain('Lesson "01-hello" exists in');
		expect(r.error).toContain('python');
		expect(r.error).toContain('go');
		expect(r.error).toContain('Pick its track, then paste again.');
	});

	test('ambiguous lesson id with a selected track resolves the chosen track', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('01-hello')), pasteCatalog, 'go');
		if (!r.ok) throw new Error(r.error);
		expect(r.files[0].path).toBe('go/modules/01-basics/lessons/01-hello.json');
		expect(JSON.parse(r.files[0].content).id).toBe('01-hello');
	});

	test('mismatched selected track falls back to the sole candidate', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('01-for')), pasteCatalog, 'go');
		if (!r.ok) throw new Error(r.error);
		expect(r.files[0].path).toBe('python/modules/02-looping/lessons/01-for.json');
	});

	test('existing lesson with a matching pinned module updates one file', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('01-for')), pasteCatalog, null, { trackId: 'python', moduleId: '02-looping' });
		if (!r.ok) throw new Error(r.error);
		expect(r.files.length).toBe(1);
		expect(r.files[0].path).toBe('python/modules/02-looping/lessons/01-for.json');
	});

	test('pinned module differing from an existing lesson module is an error', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('01-for')), pasteCatalog, null, { trackId: 'python', moduleId: '01-basics' });
		if (r.ok) throw new Error('expected pin mismatch failure, got ' + r.files[0].path);
		expect(r.error).toBe('Lesson "01-for" already belongs to module "02-looping" in track "python". Clear the module picker to update it there.');
	});

	test('new-module pin with an existing lesson is an error', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('01-for')), pasteCatalog, null, 'new-module');
		if (r.ok) throw new Error('expected new-module pin failure, got ' + r.files[0].path);
		expect(r.error).toBe('Lesson "01-for" already exists in module "02-looping". Pick that module or Auto to update it.');
	});

	test('new lesson auto-resolves by concept and inserts after the last same-concept lesson', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('04-vars-new', { concept: 'vars' })), pasteCatalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.files.map((f) => f.path)).toEqual([
			'python/modules/01-basics/lessons/04-vars-new.json',
			'python/modules/01-basics/module.json'
		]);
		const mod = JSON.parse(r.files[1].content);
		expect(mod.lessons).toEqual(['01-hello', '02-vars', '04-vars-new', '03-more']);
		expect(mod.id).toBe(pythonBasicsModule.id);
		expect(mod.title).toBe(pythonBasicsModule.title);
		expect(mod.outcome).toBe(pythonBasicsModule.outcome);
		expect(mod.schema).toBe(pythonBasicsModule.schema);
		expect(mod.concepts).toEqual(pythonBasicsModule.concepts);
	});

	test('new lesson pinned to a module stages lesson and updated module files', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('04-hello-new', { concept: 'hello' })), pasteCatalog, null, { trackId: 'python', moduleId: '01-basics' });
		if (!r.ok) throw new Error(r.error);
		expect(r.files.map((f) => f.path)).toEqual([
			'python/modules/01-basics/lessons/04-hello-new.json',
			'python/modules/01-basics/module.json'
		]);
		const mod = JSON.parse(r.files[1].content);
		expect(mod.lessons).toEqual(['01-hello', '02-vars', '03-more', '04-hello-new']);
		expect(mod.title).toBe(pythonBasicsModule.title);
		expect(mod.concepts).toEqual(pythonBasicsModule.concepts);
	});

	test('pinned module that does not teach the lesson concept is an error', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('04-loop-new', { concept: 'loops' })), pasteCatalog, null, { trackId: 'python', moduleId: '01-basics' });
		if (r.ok) throw new Error('expected wrong-concept failure, got ' + r.files[0].path);
		expect(r.error).toBe('Module "01-basics" does not teach concept "loops". Pick Auto or a module that teaches it, then paste again.');
	});

	test('new-module pin with a new lesson is an error', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('09-new')), pasteCatalog, null, 'new-module');
		if (r.ok) throw new Error('expected new-module pin failure, got ' + r.files[0].path);
		expect(r.error).toBe('A single lesson cannot start a module. Paste a module JSON with full lesson objects to add a module, or pick the module this lesson belongs to.');
	});

	test('concept taught by no module in the selected track is an error', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('09-new', { concept: 'nope' })), pasteCatalog, 'python');
		if (r.ok) throw new Error('expected tracked unknown-concept failure, got ' + r.files[0].path);
		expect(r.error).toBe('No module in track "python" teaches concept "nope". Pick another track, clear the track picker, or add the lesson with a full pack.');
	});

	test('concept taught by no module in any track is an error', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('09-new', { concept: 'nope' })), pasteCatalog);
		if (r.ok) throw new Error('expected untracked unknown-concept failure, got ' + r.files[0].path);
		expect(r.error).toBe('Concept "nope" is not taught by any module yet. Add a module that teaches it with a new-module paste, or use a full pack.');
	});

	test('concept taught in more than one module is an error naming them', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('09-new', { concept: 'hello' })), pasteCatalog);
		if (r.ok) throw new Error('expected multi-module failure, got ' + r.files[0].path);
		expect(r.error).toBe('Concept "hello" is taught in more than one module (python/01-basics, go/01-basics). Pick the module, or add this lesson with a stepwise-add paste naming the exact module.');
	});

	test('invalid lesson schema error names the field', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('01-hello', { minutes: 0 })), pasteCatalog);
		if (r.ok) throw new Error('expected schema failure, got ' + r.files[0].path);
		expect(r.error).toContain('That lesson JSON is invalid at');
		expect(r.error).toContain('minutes');
	});

	test('non-JSON lesson paste error is reported', () => {
		const r = parseSingleLessonPaste('{bad', pasteCatalog);
		if (r.ok) throw new Error('expected JSON failure, got ' + r.files[0].path);
		expect(r.error).toContain('That is not valid JSON:');
	});
});

describe('parseSingleModulePaste', () => {
	test('resolves a unique module id to its existing file path and content', () => {
		const r = parseSingleModulePaste(JSON.stringify(moduleFile('02-looping')), pasteCatalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.files.length).toBe(1);
		expect(r.files[0].path).toBe('python/modules/02-looping/module.json');
		expect(r.files[0].content).toBe(JSON.stringify(moduleFile('02-looping'), null, 2) + '\n');
	});

	test('ambiguous module id without a selected track lists the tracks', () => {
		const r = parseSingleModulePaste(JSON.stringify(moduleFile('01-basics')), pasteCatalog);
		if (r.ok) throw new Error('expected ambiguous failure, got ' + r.files[0].path);
		expect(r.error).toContain('Module "01-basics" exists in');
		expect(r.error).toContain('python');
		expect(r.error).toContain('go');
		expect(r.error).toContain('Pick its track, then paste again.');
	});

	test('ambiguous module id with a selected track resolves the chosen track', () => {
		const r = parseSingleModulePaste(JSON.stringify(moduleFile('01-basics')), pasteCatalog, 'go');
		if (!r.ok) throw new Error(r.error);
		expect(r.files[0].path).toBe('go/modules/01-basics/module.json');
		expect(JSON.parse(r.files[0].content).id).toBe('01-basics');
	});

	test('existing module with a matching pinned module updates one file', () => {
		const r = parseSingleModulePaste(JSON.stringify(moduleFile('02-looping')), pasteCatalog, null, { trackId: 'python', moduleId: '02-looping' });
		if (!r.ok) throw new Error(r.error);
		expect(r.files.length).toBe(1);
		expect(r.files[0].path).toBe('python/modules/02-looping/module.json');
	});

	test('specific pin differing from an existing module is an error', () => {
		const r = parseSingleModulePaste(JSON.stringify(moduleFile('02-looping')), pasteCatalog, null, { trackId: 'go', moduleId: '01-basics' });
		if (r.ok) throw new Error('expected pin mismatch failure, got ' + r.files[0].path);
		expect(r.error).toBe('Module "02-looping" already exists as "python/02-looping". Pick that module or Auto, then paste again.');
	});

	test('new-module pin with an existing module is an error', () => {
		const r = parseSingleModulePaste(JSON.stringify(moduleFile('01-basics')), pasteCatalog, 'python', 'new-module');
		if (r.ok) throw new Error('expected new-module pin failure, got ' + r.files[0].path);
		expect(r.error).toBe('Module "01-basics" already exists in track "python". Pick Auto or that module to update it; Add new module is for a new module id.');
	});

	test('new module id with lesson id strings only is an error', () => {
		const r = parseSingleModulePaste(JSON.stringify(moduleFile('09-new')), pasteCatalog);
		if (r.ok) throw new Error('expected string-lessons failure, got ' + r.files[0].path);
		expect(r.error).toBe('Module "09-new" is not in any track yet, and its lessons are ids only. Paste the module with full lesson objects to add it in one paste, or use a full pack.');
	});

	test('invalid module schema error names the field', () => {
		const bad = moduleFile('01-basics', { concepts: [{ id: 'hello', prerequisites: [] }] });
		const r = parseSingleModulePaste(JSON.stringify(bad), pasteCatalog);
		if (r.ok) throw new Error('expected schema failure, got ' + r.files[0].path);
		expect(r.error).toContain('That module JSON is invalid at');
		expect(r.error).toContain('concepts');
	});

	test('new module with full lesson objects stages module, lessons, and track files', () => {
		const paste = newModulePaste([lesson('01-new-hello', { concept: 'hello' }), lesson('02-new-loop', { concept: 'loops' })]);
		const r = parseSingleModulePaste(JSON.stringify(paste), pasteCatalog, 'python', 'new-module');
		if (!r.ok) throw new Error(r.error);
		expect(r.files.map((f) => f.path)).toEqual([
			'python/modules/09-new-module/module.json',
			'python/modules/09-new-module/lessons/01-new-hello.json',
			'python/modules/09-new-module/lessons/02-new-loop.json',
			'python/track.json'
		]);
		expect(JSON.parse(r.files[0].content)).toEqual({ ...paste, lessons: ['01-new-hello', '02-new-loop'] });
		expect(JSON.parse(r.files[1].content).id).toBe('01-new-hello');
		expect(JSON.parse(r.files[2].content).id).toBe('02-new-loop');
		expect(JSON.parse(r.files[3].content)).toEqual({ ...pythonTrackFile, modules: [...pythonTrackFile.modules, '09-new-module'] });
		for (const f of r.files) expect(f.content.endsWith('\n')).toBe(true);
	});

	test('new module in a sole-track catalog resolves without a selected track', () => {
		const singleTrackCatalog: PasteCatalog = { lessons: pasteCatalog.lessons, modules: pasteCatalog.modules, tracks: [pasteCatalog.tracks[0]] };
		const paste = newModulePaste([lesson('01-new-hello', { concept: 'hello' })]);
		const r = parseSingleModulePaste(JSON.stringify(paste), singleTrackCatalog, null, 'new-module');
		if (!r.ok) throw new Error(r.error);
		expect(r.files[0].path).toBe('python/modules/09-new-module/module.json');
		expect(r.files[r.files.length - 1].path).toBe('python/track.json');
	});

	test('new module with several tracks and no selected track is an error', () => {
		const paste = newModulePaste([lesson('01-new-hello', { concept: 'hello' })]);
		const r = parseSingleModulePaste(JSON.stringify(paste), pasteCatalog, null, 'new-module');
		if (r.ok) throw new Error('expected multi-track failure, got ' + r.files[0].path);
		expect(r.error).toBe('Pick the track for new module "09-new-module", then paste again.');
	});

	test('duplicate inline lesson ids in a new module paste are an error', () => {
		const paste = newModulePaste([lesson('01-dup'), lesson('01-dup')]);
		const r = parseSingleModulePaste(JSON.stringify(paste), pasteCatalog, 'python', 'new-module');
		if (r.ok) throw new Error('expected duplicate failure, got ' + r.files[0].path);
		expect(r.error).toBe('Module paste contains duplicate lesson id "01-dup".');
	});

	test('inline lesson concept outside the new module concepts is an error', () => {
		const paste = newModulePaste([lesson('01-x', { concept: 'vars' })]);
		const r = parseSingleModulePaste(JSON.stringify(paste), pasteCatalog, 'python', 'new-module');
		if (r.ok) throw new Error('expected concept failure, got ' + r.files[0].path);
		expect(r.error).toBe("Lesson \"01-x\" has concept \"vars\" which is not in this module's concepts.");
	});

	test('inline lesson already in the chosen track is an error', () => {
		const paste = newModulePaste([lesson('01-hello', { concept: 'hello' })]);
		const r = parseSingleModulePaste(JSON.stringify(paste), pasteCatalog, 'python', 'new-module');
		if (r.ok) throw new Error('expected existing-lesson failure, got ' + r.files[0].path);
		expect(r.error).toBe('Lesson "01-hello" already exists in track "python" (module "01-basics"). Paste it alone to update it.');
	});

	test('inline lesson existing only in another track is allowed', () => {
		const paste = newModulePaste([lesson('01-for', { concept: 'loops' })]);
		const r = parseSingleModulePaste(JSON.stringify(paste), pasteCatalog, 'go', 'new-module');
		if (!r.ok) throw new Error(r.error);
		expect(r.files.map((f) => f.path)).toEqual([
			'go/modules/09-new-module/module.json',
			'go/modules/09-new-module/lessons/01-for.json',
			'go/track.json'
		]);
		expect(JSON.parse(r.files[2].content)).toEqual({ ...goTrackFile, modules: [...goTrackFile.modules, '09-new-module'] });
	});

	test('new module paste with no lessons is an error', () => {
		const paste = newModulePaste([]);
		const r = parseSingleModulePaste(JSON.stringify(paste), pasteCatalog, 'python', 'new-module');
		if (r.ok) throw new Error('expected empty failure, got ' + r.files[0].path);
		expect(r.error).toBe('A new module paste must include its lesson objects. Paste the module JSON with full lesson objects, or use a full pack.');
	});

	test('mixed string and object lessons are an error', () => {
		const paste = newModulePaste(['01-hello', lesson('02-x', { concept: 'hello' })]);
		const r = parseSingleModulePaste(JSON.stringify(paste), pasteCatalog, 'python', 'new-module');
		if (r.ok) throw new Error('expected mixed failure, got ' + r.files[0].path);
		expect(r.error).toBe('Module lessons must be all lesson ids (existing module) or all full lesson objects (new module).');
	});

	test('existing module paste with full lesson objects is an error', () => {
		const paste = { ...moduleFile('01-basics'), lessons: [lesson('01-hello')] };
		const r = parseSingleModulePaste(JSON.stringify(paste), pasteCatalog);
		if (r.ok) throw new Error('expected existing-objects failure, got ' + r.files[0].path);
		expect(r.error).toBe('Module "01-basics" already exists in python, go. Paste its module.json with lesson ids to update it, or paste one lesson at a time.');
	});

	test('specific existing-module pin with a new module paste is an error', () => {
		const paste = newModulePaste([lesson('01-new-hello', { concept: 'hello' })]);
		const r = parseSingleModulePaste(JSON.stringify(paste), pasteCatalog, 'python', { trackId: 'python', moduleId: '01-basics' });
		if (r.ok) throw new Error('expected specific-pin failure, got ' + r.files[0].path);
		expect(r.error).toBe('You picked existing module "01-basics", but this paste creates new module "09-new-module". Pick Add new module or Auto, then paste again.');
	});

	test('invalid inline lesson names its index, id, and field', () => {
		const paste = newModulePaste([lesson('01-bad', { minutes: 0 })]);
		const r = parseSingleModulePaste(JSON.stringify(paste), pasteCatalog, 'python', 'new-module');
		if (r.ok) throw new Error('expected invalid-lesson failure, got ' + r.files[0].path);
		expect(r.error).toContain('Lesson at index 0 ("01-bad") in module paste is invalid at');
		expect(r.error).toContain('minutes');
	});
});


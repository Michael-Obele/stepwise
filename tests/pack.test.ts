import { describe, expect, test } from 'bun:test';
import { expandPack, isPackJson, parsePack, parseSingleLessonPaste, parseSingleModulePaste } from '../src/lib/content/pack';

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

const lessonCatalog = [
	{ trackId: 'python', moduleId: '01-basics', lessonId: '01-hello' },
	{ trackId: 'go', moduleId: '01-basics', lessonId: '01-hello' },
	{ trackId: 'python', moduleId: '02-looping', lessonId: '01-for' }
];

const moduleCatalog = [
	{ trackId: 'python', moduleId: '01-basics' },
	{ trackId: 'go', moduleId: '01-basics' },
	{ trackId: 'python', moduleId: '02-looping' }
];

describe('parseSingleLessonPaste', () => {
	test('resolves a unique lesson id to its existing file path and content', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('01-for')), lessonCatalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.file.path).toBe('python/modules/02-looping/lessons/01-for.json');
		expect(r.file.content).toBe(JSON.stringify(lesson('01-for'), null, 2) + '\n');
	});

	test('ambiguous lesson id without a selected track lists the tracks', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('01-hello')), lessonCatalog);
		if (r.ok) throw new Error('expected ambiguous failure, got ' + r.file.path);
		expect(r.error).toContain('Lesson "01-hello" exists in');
		expect(r.error).toContain('python');
		expect(r.error).toContain('go');
		expect(r.error).toContain('Pick its track above');
	});

	test('ambiguous lesson id with a selected track resolves the chosen track', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('01-hello')), lessonCatalog, 'go');
		if (!r.ok) throw new Error(r.error);
		expect(r.file.path).toBe('go/modules/01-basics/lessons/01-hello.json');
		expect(JSON.parse(r.file.content).id).toBe('01-hello');
	});

	test('unknown lesson id error points to a full pack', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('09-new')), lessonCatalog);
		if (r.ok) throw new Error('expected unknown failure, got ' + r.file.path);
		expect(r.error).toContain('Lesson "09-new" is not in any track yet.');
		expect(r.error).toContain('full pack with the updated module file (see guide step 4)');
	});

	test('invalid lesson schema error names the field', () => {
		const r = parseSingleLessonPaste(JSON.stringify(lesson('01-hello', { minutes: 0 })), lessonCatalog);
		if (r.ok) throw new Error('expected schema failure, got ' + r.file.path);
		expect(r.error).toContain('That lesson JSON is invalid at');
		expect(r.error).toContain('minutes');
	});

	test('non-JSON lesson paste error is reported', () => {
		const r = parseSingleLessonPaste('{bad', lessonCatalog);
		if (r.ok) throw new Error('expected JSON failure, got ' + r.file.path);
		expect(r.error).toContain('That is not valid JSON:');
	});
});

describe('parseSingleModulePaste', () => {
	test('resolves a unique module id to its existing file path and content', () => {
		const r = parseSingleModulePaste(JSON.stringify(moduleFile('02-looping')), moduleCatalog);
		if (!r.ok) throw new Error(r.error);
		expect(r.file.path).toBe('python/modules/02-looping/module.json');
		expect(r.file.content).toBe(JSON.stringify(moduleFile('02-looping'), null, 2) + '\n');
	});

	test('ambiguous module id without a selected track lists the tracks', () => {
		const r = parseSingleModulePaste(JSON.stringify(moduleFile('01-basics')), moduleCatalog);
		if (r.ok) throw new Error('expected ambiguous failure, got ' + r.file.path);
		expect(r.error).toContain('Module "01-basics" exists in');
		expect(r.error).toContain('python');
		expect(r.error).toContain('go');
		expect(r.error).toContain('Pick its track above');
	});

	test('ambiguous module id with a selected track resolves the chosen track', () => {
		const r = parseSingleModulePaste(JSON.stringify(moduleFile('01-basics')), moduleCatalog, 'go');
		if (!r.ok) throw new Error(r.error);
		expect(r.file.path).toBe('go/modules/01-basics/module.json');
		expect(JSON.parse(r.file.content).id).toBe('01-basics');
	});

	test('unknown module id error points to a full pack', () => {
		const r = parseSingleModulePaste(JSON.stringify(moduleFile('09-new')), moduleCatalog);
		if (r.ok) throw new Error('expected unknown failure, got ' + r.file.path);
		expect(r.error).toContain('Module "09-new" is not in any track yet.');
		expect(r.error).toContain('New modules need a full pack.');
	});

	test('invalid module schema error names the field', () => {
		const bad = moduleFile('01-basics', { concepts: [{ id: 'hello', prerequisites: [] }] });
		const r = parseSingleModulePaste(JSON.stringify(bad), moduleCatalog);
		if (r.ok) throw new Error('expected schema failure, got ' + r.file.path);
		expect(r.error).toContain('That module JSON is invalid at');
		expect(r.error).toContain('concepts');
	});
});

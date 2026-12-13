import { describe, expect, mock, test } from 'bun:test';
import * as v from 'valibot';

// runner.remote.ts builds its form schema at module level via
// `form(runInputSchema, handler)` from '$app/server'. Capture that schema
// with a mock so the exact production schema (profile picklist plus the
// parseTestFiles/parseArgv/parseStdin checks) is exercised here, not a copy.
let capturedSchema: unknown;
let capturedHandler: unknown;
mock.module('$app/server', () => ({
	getRequestEvent: () => {
		throw new Error('no request event in tests');
	},
	form: (schema: unknown, handler: unknown) => {
		capturedSchema = schema;
		capturedHandler = handler;
		return handler;
	},
	query: (handler: unknown) => handler,
}));

await import('../src/lib/remote/runner.remote.ts');

const {
	isKnownProfile,
	isSafeProjectFilePath,
	validateProjectFiles,
	KNOWN_PROFILES,
	profileForRun,
	profileForTest,
} = await import('../src/lib/runner/profiles');

function parseRunInput(input: Record<string, unknown>) {
	if (capturedSchema === undefined) throw new Error('runner form schema was not captured');
	return v.safeParse(capturedSchema as v.GenericSchema<Record<string, unknown>>, input);
}

const HELLO_B64 = Buffer.from('hello', 'utf8').toString('base64');

describe('captured runner schema', () => {
	test('mock captured the production form schema and handler', () => {
		expect(capturedSchema).toBeDefined();
		expect(typeof capturedHandler).toBe('function');
	});

	test('valid python-run input decodes base64 code and parses testFiles JSON', () => {
		const result = parseRunInput({
			profile: 'python-run',
			code: HELLO_B64,
			testFiles: JSON.stringify({ 'test_main.py': 'assert True' }),
		});
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.output['code']).toBe('hello');
			expect(result.output['testFiles']).toEqual({ 'test_main.py': 'assert True' });
		}
	});

	test('profile allowlist rejects unknown profiles', () => {
		for (const profile of ['cpp-run', 'go', 'GO-RUN', '', 'python', 'dart_tests']) {
			const result = parseRunInput({ profile, code: HELLO_B64 });
			expect(result.success).toBe(false);
		}
	});

	test('every KNOWN_PROFILES entry passes the picklist', () => {
		for (const profile of KNOWN_PROFILES) {
			expect(parseRunInput({ profile, code: HELLO_B64 }).success).toBe(true);
		}
	});

	test('non-base64 code is rejected', () => {
		expect(parseRunInput({ profile: 'go-run', code: 'not base64!!' }).success).toBe(false);
	});

	test('testFiles with an unsafe path is rejected through isSafeProjectFilePath', () => {
		for (const key of ['../evil.py', 'a/../../evil.py', '/abs/test.py', 'a\\..\\evil.py']) {
			const result = parseRunInput({
				profile: 'python-test',
				code: HELLO_B64,
				testFiles: JSON.stringify({ [key]: 'x' }),
			});
			expect(result.success).toBe(false);
		}
	});

	test('testFiles with 51 entries exceeds the remote cap', () => {
		const files: Record<string, string> = {};
		for (let i = 0; i < 51; i++) files['t' + i + '.py'] = 'x';
		const result = parseRunInput({
			profile: 'python-test',
			code: HELLO_B64,
			testFiles: JSON.stringify(files),
		});
		expect(result.success).toBe(false);
	});

	test('testFiles that is not a JSON object is rejected', () => {
		for (const text of ['[1,2]', '"x"', '42', '{broken']) {
			const result = parseRunInput({ profile: 'python-test', code: HELLO_B64, testFiles: text });
			expect(result.success).toBe(false);
		}
	});

	test('argv with 9 entries is rejected', () => {
		const result = parseRunInput({
			profile: 'go-run',
			code: HELLO_B64,
			argv: JSON.stringify(Array.from({ length: 9 }, (_, i) => 'a' + i)),
		});
		expect(result.success).toBe(false);
	});

	test('files with an unsafe path is rejected through validateProjectFiles', () => {
		const result = parseRunInput({
			profile: 'go-run',
			code: HELLO_B64,
			files: JSON.stringify({ '../evil.go': 'package main' }),
		});
		expect(result.success).toBe(false);
	});
});

describe('isSafeProjectFilePath (profile seam used by parseTestFiles)', () => {
	test('accepts ordinary relative paths', () => {
		for (const p of ['main.go', 'src/main.go', 'tests/x_test.py', 'a-b_c/d e.txt', 'x/../y'.replace('../', 'sub/')]) {
			expect(isSafeProjectFilePath(p)).toBe(true);
		}
	});

	test('rejects traversal, absolute, drive, NUL, and empty paths', () => {
		for (const p of ['', '../evil', 'a/../b', 'a\\..\\b', '/abs', '\\abs', 'C:x', 'C:\\x', 'a\0b']) {
			expect(isSafeProjectFilePath(p)).toBe(false);
		}
	});
});

describe('validateProjectFiles (profile seam used by parseProjectFiles)', () => {
	test('undefined and empty records are valid', () => {
		expect(validateProjectFiles(undefined)).toBe(true);
		expect(validateProjectFiles({})).toBe(true);
	});

	test('a normal project record is valid', () => {
		expect(validateProjectFiles({ 'main.go': 'package main', 'go.mod': 'module x' })).toBe(true);
	});

	test('unsafe key, over-50 count, and over-1MB file are rejected', () => {
		expect(validateProjectFiles({ '../x.go': 'x' })).toBe(false);
		const many: Record<string, string> = {};
		for (let i = 0; i < 51; i++) many['f' + i + '.txt'] = 'x';
		expect(validateProjectFiles(many)).toBe(false);
		expect(validateProjectFiles({ 'big.txt': 'x'.repeat(1024 * 1024 + 1) })).toBe(false);
	});

	test('non-string content is rejected at runtime', () => {
		expect(validateProjectFiles({ 'a.txt': 42 as unknown as string })).toBe(false);
	});
});

describe('profile allowlist helpers', () => {
	test('KNOWN_PROFILES is the 8 runner profiles and isKnownProfile agrees', () => {
		expect(KNOWN_PROFILES).toHaveLength(8);
		for (const p of KNOWN_PROFILES) expect(isKnownProfile(p)).toBe(true);
		for (const p of ['cpp-run', 'go', '', 'GO-RUN', 'rust']) expect(isKnownProfile(p)).toBe(false);
	});

	test('profileForRun only maps *-run profiles', () => {
		expect(profileForRun('go-run')).toBe('go-run');
		expect(profileForRun('go-test')).toBeNull();
		expect(profileForRun('bogus-run')).toBeNull();
	});

	test('profileForTest maps each *-run profile to its *-test profile', () => {
		expect(profileForTest('dart-run')).toBe('dart-test');
		expect(profileForTest('go-run')).toBe('go-test');
		expect(profileForTest('rust-run')).toBe('rust-test');
		expect(profileForTest('python-run')).toBe('python-test');
		expect(profileForTest('go-test')).toBeNull();
		expect(profileForTest('bogus')).toBeNull();
	});
});

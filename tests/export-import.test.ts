import { describe, expect, test } from 'bun:test';
import { parseProgress, progressCounts, serializeProgress } from '../src/lib/progress/exportImport';

const ISO = '2026-01-02T03:04:05.000Z';

function baseExport() {
	return {
		schema: 1,
		exportedAt: ISO,
		finished: {
			'go/01-hello': { finishedAt: ISO, skipped: [], attested: [0], verified: [1] },
		},
		answers: {
			'go/01-hello#0': { picked: 2, updatedAt: ISO },
		},
		settings: {},
	};
}

function parseError(text: string): string {
	try {
		parseProgress(text);
	} catch (err) {
		return err instanceof Error ? err.message : String(err);
	}
	throw new Error('expected parseProgress to throw');
}

describe('parseProgress', () => {
	test('parses a minimal base export', () => {
		const parsed = parseProgress(JSON.stringify(baseExport()));
		expect(parsed.schema).toBe(1);
		expect(parsed.finished['go/01-hello']).toEqual({
			finishedAt: ISO,
			skipped: [],
			attested: [0],
			verified: [1],
		});
		expect(parsed.answers['go/01-hello#0']).toEqual({ picked: 2, updatedAt: ISO });
		expect(progressCounts(parsed)).toEqual({ finished: 1, answers: 1 });
	});

	test('rejects truncated JSON with a (root) not-valid-JSON error', () => {
		const message = parseError('{"schema":1,');
		expect(message).toContain('(root)');
		expect(message).toContain('not valid JSON');
	});

	test('rejects schema 2 at the schema path', () => {
		const doc = { ...baseExport(), schema: 2 };
		const message = parseError(JSON.stringify(doc));
		expect(message).toContain('schema');
	});

	test('rejects a bad ISO timestamp at the exportedAt path', () => {
		const doc = { ...baseExport(), exportedAt: 'not-a-date' };
		const message = parseError(JSON.stringify(doc));
		expect(message).toContain('exportedAt');
		expect(message).toContain('ISO');
	});

	test('rejects 10001 answers', () => {
		const answers: Record<string, { updatedAt: string }> = {};
		for (let i = 0; i <= 10000; i++) answers['go/01-hello#' + i] = { updatedAt: ISO };
		const doc = { ...baseExport(), answers };
		const message = parseError(JSON.stringify(doc));
		expect(message).toContain('answers');
		expect(message).toContain('at most 10000 answers');
	});

	test('rejects 5001 finished lessons', () => {
		const finished: Record<string, unknown> = {};
		for (let i = 0; i <= 5000; i++) {
			finished['go/lesson-' + i] = { finishedAt: ISO, skipped: [], attested: [], verified: [] };
		}
		const doc = { ...baseExport(), finished };
		const message = parseError(JSON.stringify(doc));
		expect(message).toContain('finished');
		expect(message).toContain('at most 5000 finished lessons');
	});

	test('rejects editorText over 1 MB', () => {
		const doc = baseExport();
		doc.answers['go/01-hello#0'] = {
			...doc.answers['go/01-hello#0'],
			editorText: 'x'.repeat(1024 * 1024 + 1),
		} as typeof doc.answers['go/01-hello#0'];
		const message = parseError(JSON.stringify(doc));
		expect(message).toContain('editorText');
	});

	test('rejects runArgv with 9 items', () => {
		const doc = baseExport();
		(doc.answers['go/01-hello#0'] as Record<string, unknown>).runArgv = Array.from(
			{ length: 9 },
			() => 'a',
		);
		const message = parseError(JSON.stringify(doc));
		expect(message).toContain('runArgv');
	});

	test('rejects runStdin with 10241 chars', () => {
		const doc = baseExport();
		(doc.answers['go/01-hello#0'] as Record<string, unknown>).runStdin = 'x'.repeat(10241);
		const message = parseError(JSON.stringify(doc));
		expect(message).toContain('runStdin');
	});

	test('rejects files with 51 entries', () => {
		const doc = baseExport();
		const files: Record<string, string> = {};
		for (let i = 0; i <= 50; i++) files['file-' + i + '.txt'] = 'x';
		(doc.answers['go/01-hello#0'] as Record<string, unknown>).files = files;
		const message = parseError(JSON.stringify(doc));
		expect(message).toContain('files');
		expect(message).toContain('at most 50 project files');
	});

	test('accepts editorText of exactly 1048576 chars', () => {
		const doc = baseExport();
		const editorText = 'x'.repeat(1048576);
		(doc.answers['go/01-hello#0'] as Record<string, unknown>).editorText = editorText;
		const parsed = parseProgress(JSON.stringify(doc));
		expect(parsed.answers['go/01-hello#0']?.editorText).toBe(editorText);
	});

	test('accepts runArgv/runStdin/files exactly at their caps', () => {
		const doc = baseExport();
		const files: Record<string, string> = {};
		for (let i = 0; i < 50; i++) files['file-' + i + '.txt'] = 'x';
		const answer = doc.answers['go/01-hello#0'] as Record<string, unknown>;
		answer.runArgv = Array.from({ length: 8 }, () => 'a');
		answer.runStdin = 'x'.repeat(10240);
		answer.files = files;
		const parsed = parseProgress(JSON.stringify(doc));
		const parsedAnswer = parsed.answers['go/01-hello#0'];
		expect(parsedAnswer?.runArgv).toHaveLength(8);
		expect(parsedAnswer?.runStdin).toHaveLength(10240);
		expect(Object.keys(parsedAnswer?.files ?? {})).toHaveLength(50);
	});
});

describe('serializeProgress round-trip', () => {
	test('serialize -> parse preserves finished/answers incl files and run fields, and omits generic settings', () => {
		const serialized = serializeProgress({
			finished: [
				{
					id: 'go/01-hello',
					finishedAt: ISO,
					skipped: [1],
					attested: [0],
					verified: [],
				},
			],
			answers: [
				{
					id: 'go/01-hello#2',
					editorText: 'package main',
					files: { 'main.go': 'package main', 'go.mod': 'module example' },
					runArgv: ['-run', 'Example'],
					runStdin: 'hello\n',
					updatedAt: ISO,
				},
			],
			settings: [
				{ id: 'reducedMotion', reducedMotion: 'reduce' },
				{ id: 'demo:predict', value: { secret: 'generic-value-should-not-export' } },
			],
		});

		expect(serialized).not.toContain('demo:predict');
		expect(serialized).not.toContain('generic-value-should-not-export');

		const parsed = parseProgress(serialized);
		expect(parsed.settings).toEqual({ reducedMotion: 'reduce' });
		expect(parsed.finished['go/01-hello']).toEqual({
			finishedAt: ISO,
			skipped: [1],
			attested: [0],
			verified: [],
		});
		expect(parsed.answers['go/01-hello#2']).toEqual({
			editorText: 'package main',
			files: { 'main.go': 'package main', 'go.mod': 'module example' },
			runArgv: ['-run', 'Example'],
			runStdin: 'hello\n',
			updatedAt: ISO,
		});
		expect(progressCounts(parsed)).toEqual({ finished: 1, answers: 1 });
	});
});

import { describe, expect, test } from 'bun:test';
import {
	formatImportSuccess,
	formatImportSummary,
	totalLessons,
} from '../src/lib/components/setup/importSummary';
import type { ImportSummary } from '../src/lib/content/pack';

function summary(over: Partial<ImportSummary>): ImportSummary {
	return {
		kind: 'new-module',
		trackId: 'python',
		trackTitle: 'Python',
		modules: [{ id: 'loops', title: 'Loops', lessonCount: 3, isNew: true }],
		fileCount: 5,
		...over,
	};
}

describe('formatImportSummary', () => {
	test('new track with plural modules and lessons', () => {
		const text = formatImportSummary(
			summary({
				kind: 'new-track',
				trackTitle: 'Zig',
				modules: [
					{ id: 'basics', title: 'Basics', lessonCount: 4, isNew: true },
					{ id: 'loops', title: 'Loops', lessonCount: 2, isNew: true },
				],
			}),
		);
		expect(text).toBe('New track: Zig · 2 modules · 6 lessons');
	});

	test('new track with one module and one lesson', () => {
		const text = formatImportSummary(
			summary({
				kind: 'new-track',
				trackTitle: 'Zig',
				modules: [{ id: 'basics', title: 'Basics', lessonCount: 1, isNew: true }],
			}),
		);
		expect(text).toBe('New track: Zig · 1 module · 1 lesson');
	});

	test('new module in an existing track', () => {
		expect(formatImportSummary(summary({}))).toBe('Python · new module “Loops” · 3 lessons');
	});

	test('several new modules are listed with counts', () => {
		const text = formatImportSummary(
			summary({
				modules: [
					{ id: 'loops', title: 'Loops', lessonCount: 3, isNew: true },
					{ id: 'functions', title: 'Functions', lessonCount: 1, isNew: true },
				],
			}),
		);
		expect(text).toBe('Python · new modules: “Loops” (3 lessons), “Functions” (1 lesson)');
	});

	test('update module', () => {
		const text = formatImportSummary(
			summary({
				kind: 'update-module',
				modules: [{ id: 'loops', title: 'Loops', lessonCount: 2, isNew: false }],
			}),
		);
		expect(text).toBe('Python · update Loops · 2 lessons');
	});

	test('update lessons with one lesson', () => {
		const text = formatImportSummary(
			summary({
				kind: 'update-lessons',
				modules: [{ id: 'loops', title: 'Loops', lessonCount: 1, isNew: false }],
			}),
		);
		expect(text).toBe('Python · update Loops · 1 lesson');
	});

	test('update several modules lists each one', () => {
		const text = formatImportSummary(
			summary({
				kind: 'update-module',
				modules: [
					{ id: 'loops', title: 'Loops', lessonCount: 2, isNew: false },
					{ id: 'functions', title: 'Functions', lessonCount: 1, isNew: false },
				],
			}),
		);
		expect(text).toBe('Python · update: “Loops” (2 lessons), “Functions” (1 lesson)');
	});

	test('new module list lists several new modules', () => {
		const text = formatImportSummary(
			summary({
				kind: 'new-module',
				modules: [
					{ id: 'loops', title: 'Loops', lessonCount: 2, isNew: true },
					{ id: 'functions', title: 'Functions', lessonCount: 1, isNew: true },
				],
			}),
		);
		expect(text).toBe('Python · new modules: “Loops” (2 lessons), “Functions” (1 lesson)');
	});
});

describe('formatImportSuccess and totalLessons', () => {
	test('added lessons to an existing track', () => {
		expect(formatImportSuccess(summary({}))).toBe('Added 3 lessons to Python.');
	});

	test('added lessons in a new track', () => {
		const text = formatImportSuccess(
			summary({
				kind: 'new-track',
				trackTitle: 'Zig',
				modules: [{ id: 'basics', title: 'Basics', lessonCount: 1, isNew: true }],
			}),
		);
		expect(text).toBe('Added 1 lesson in new track Zig.');
	});

	test('updated lessons', () => {
		const text = formatImportSuccess(
			summary({
				kind: 'update-lessons',
				modules: [{ id: 'loops', title: 'Loops', lessonCount: 1, isNew: false }],
			}),
		);
		expect(text).toBe('Updated 1 lesson in Python.');
	});

	test('updated module', () => {
		const text = formatImportSuccess(
			summary({
				kind: 'update-module',
				modules: [{ id: 'loops', title: 'Loops', lessonCount: 2, isNew: false }],
			}),
		);
		expect(text).toBe('Updated 2 lessons in Python.');
	});

	test('totalLessons sums module counts', () => {
		const value = summary({
			modules: [
				{ id: 'loops', title: 'Loops', lessonCount: 3, isNew: true },
				{ id: 'functions', title: 'Functions', lessonCount: 2, isNew: true },
			],
		});
		expect(totalLessons(value)).toBe(5);
	});
});

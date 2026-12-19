import { describe, expect, test } from 'bun:test';
import { normalizeSearch, searchLessons } from '../src/routes/lessons/lessonSearch';
import type { LessonListTrack } from '../src/routes/lessons/+page.server';

function fixture(): LessonListTrack[] {
	return [
		{
			track: {
				schema: 1,
				id: 'kotlin',
				title: 'Kotlin',
				languageVersion: 'kotlinc-jvm 2.1.0',
				profile: 'kotlin-run',
				modules: ['01-basics', '02-functions']
			},
			modules: [
				{
					schema: 1,
					id: '01-basics',
					title: 'Basics',
					outcome: 'Write a small Kotlin program.',
					concepts: [
						{ id: 'hello', title: 'Hello program', prerequisites: [] },
						{ id: 'variables', title: 'Variables', prerequisites: ['hello'] }
					],
					lessons: ['01-hello', '02-values']
				},
				{
					schema: 1,
					id: '02-functions',
					title: 'Functions',
					outcome: 'Define and call your own function.',
					concepts: [{ id: 'functions', title: 'Functions', prerequisites: [] }],
					lessons: ['03-functions']
				}
			],
			lessons: [
				{
					trackId: 'kotlin',
					moduleId: '01-basics',
					lessonId: '01-hello',
					title: 'Hello, Kotlin',
					minutes: 8,
					conceptId: 'hello',
					prerequisites: []
				},
				{
					trackId: 'kotlin',
					moduleId: '01-basics',
					lessonId: '02-values',
					title: 'Values and types',
					minutes: 6,
					conceptId: 'variables',
					prerequisites: ['01-hello']
				},
				{
					trackId: 'kotlin',
					moduleId: '02-functions',
					lessonId: '03-functions',
					title: 'Your first function',
					minutes: 10,
					conceptId: 'functions',
					prerequisites: []
				}
			],
			concepts: [
				{ trackId: 'kotlin', moduleId: '01-basics', conceptId: 'hello', title: 'Hello program', prerequisites: [] },
				{ trackId: 'kotlin', moduleId: '01-basics', conceptId: 'variables', title: 'Variables', prerequisites: ['hello'] },
				{ trackId: 'kotlin', moduleId: '02-functions', conceptId: 'functions', title: 'Functions', prerequisites: [] }
			],
			error: null
		}
	];
}

describe('normalizeSearch', () => {
	test('trims and lowercases', () => {
		expect(normalizeSearch('  Hello Kotlin  ')).toBe('hello kotlin');
	});

	test('keeps an empty query empty', () => {
		expect(normalizeSearch('   ')).toBe('');
	});
});

describe('searchLessons', () => {
	test('returns nothing for an empty or whitespace query', () => {
		expect(searchLessons(fixture(), '')).toEqual([]);
		expect(searchLessons(fixture(), '   ')).toEqual([]);
	});

	test('matches a lesson title case-insensitively with surrounding whitespace', () => {
		const results = searchLessons(fixture(), '  VALUES AND TYPES ');
		expect(results).toHaveLength(1);
		expect(results[0].count).toBe(1);
		expect(results[0].modules[0].matches[0].lesson.lessonId).toBe('02-values');
	});

	test('matches a lesson id', () => {
		const results = searchLessons(fixture(), '03-functions');
		expect(results[0].modules[0].matches[0].lesson.lessonId).toBe('03-functions');
	});

	test('matches a concept title', () => {
		const results = searchLessons(fixture(), 'hello program');
		expect(results[0].count).toBe(1);
		expect(results[0].modules[0].matches[0].concept?.conceptId).toBe('hello');
	});

	test('matches a module title and includes its lessons', () => {
		const results = searchLessons(fixture(), 'basics');
		expect(results[0].modules).toHaveLength(1);
		expect(results[0].count).toBe(2);
	});

	test('matches a module outcome', () => {
		const results = searchLessons(fixture(), 'write a small');
		expect(results[0].count).toBe(2);
	});

	test('matches a track title and includes every lesson', () => {
		const results = searchLessons(fixture(), 'KOTLIN');
		expect(results[0].count).toBe(3);
		expect(results[0].modules).toHaveLength(2);
	});

	test('matches a track id', () => {
		const results = searchLessons(fixture(), 'kotlin');
		expect(results[0].count).toBe(3);
	});

	test('returns nothing when no field matches', () => {
		expect(searchLessons(fixture(), 'python')).toEqual([]);
	});
});

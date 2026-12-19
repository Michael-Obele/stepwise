import { describe, expect, test } from 'bun:test';
import {
	buildCatalogOverview,
	trackLessonCount,
	type OverviewLesson,
	type OverviewModule,
	type OverviewTrack
} from '../src/routes/setup/build/catalogOverview';

const tracks: OverviewTrack[] = [
	{ id: 'python', title: 'Python', profile: 'python-run', languageVersion: 'Python 3.12.3', modules: ['01-basics'] },
	{ id: 'go', title: 'Go', profile: 'go-run', languageVersion: 'go1.22', modules: ['01-basics'] }
];
const modulesByTrack: Record<string, OverviewModule[]> = {
	python: [
		{
			id: '01-basics',
			title: 'Basics',
			outcome: 'Run your first program.',
			concepts: [
				{ id: 'hello', title: 'Hello', prerequisites: [] },
				{ id: 'variables', title: 'Variables', prerequisites: ['hello'] }
			]
		}
	],
	go: []
};
const lessons: OverviewLesson[] = [
	{ trackId: 'python', moduleId: '01-basics', lessonId: '01-hello', title: 'Hello, Python', minutes: 3, conceptId: 'hello', prerequisites: [] },
	{ trackId: 'python', moduleId: '01-basics', lessonId: '02-variables', title: 'Variables', minutes: 4, conceptId: 'variables', prerequisites: ['hello'] },
	{ trackId: 'go', moduleId: '01-basics', lessonId: '01-start', title: 'Start', minutes: 5, conceptId: 'hello', prerequisites: [] }
];

describe('buildCatalogOverview', () => {
	test('empty selection attaches nothing', () => {
		expect(buildCatalogOverview('', tracks, modulesByTrack, lessons)).toBe('');
	});

	test('existing track lists modules, concepts with prerequisites, and lessons in order', () => {
		const text = buildCatalogOverview('python', tracks, modulesByTrack, lessons);
		expect(text).toContain('Selected track: python (Python; profile python-run; Python 3.12.3)');
		expect(text).toContain('Other tracks in this copy: go — 1 lessons.');
		expect(text).toContain('Module 01-basics: Basics');
		expect(text).toContain('- variables: Variables (prerequisites: hello)');
		expect(text).toContain('1. 01-hello — Hello, Python [concept: hello; ~3 min; requires: none]');
		expect(text).toContain('2. 02-variables — Variables [concept: variables; ~4 min; requires: hello]');
		expect(text.indexOf('01-hello')).toBeLessThan(text.indexOf('02-variables'));
	});

	test('new language selection says brand-new and lists others as examples only', () => {
		const text = buildCatalogOverview('__new__', tracks, modulesByTrack, lessons);
		expect(text).toContain('a NEW language that is not in Stepwise yet');
		expect(text).toContain('structure and voice examples only');
		expect(text).toContain('python — 2 lessons');
		expect(text).not.toContain('01-hello');
	});

	test('trackLessonCount counts per track', () => {
		expect(trackLessonCount('python', lessons)).toBe(2);
		expect(trackLessonCount('rust', lessons)).toBe(0);
	});
});

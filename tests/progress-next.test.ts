import { describe, expect, test } from 'bun:test';
import { lessonKey, nextLessonInOrder, reviewStartIndex, type LessonForProgress } from '../src/lib/progress/logic';

type Lesson = LessonForProgress & { probe?: boolean };

function lesson(trackId: string, lessonId: string, conceptId: string, prerequisites: string[] = [], probe?: boolean): Lesson {
	return { trackId, lessonId, conceptId, prerequisites, probe };
}

describe('nextLessonInOrder', () => {
	test('empty list gives undefined', () => {
		expect(nextLessonInOrder([], new Set())).toBeUndefined();
	});

	test('all finished gives undefined', () => {
		const lessons = [lesson('rust', '01', 'hello'), lesson('rust', '02', 'vars')];
		const finished = new Set(lessons.map((l) => lessonKey(l.trackId, l.lessonId)));
		expect(nextLessonInOrder(lessons, finished)).toBeUndefined();
	});

	test('first unfinished and unlocked lesson is returned, in array order', () => {
		const first = lesson('rust', '01', 'hello');
		const second = lesson('rust', '02', 'vars');
		expect(nextLessonInOrder([first, second], new Set())).toBe(first);
		expect(nextLessonInOrder([second, first], new Set())).toBe(second);
		const finishedFirst = new Set([lessonKey('rust', '01')]);
		expect(nextLessonInOrder([first, second], finishedFirst)).toBe(second);
	});

	test('locked first lesson (missing concept prerequisite) is skipped to the next unlocked lesson', () => {
		const locked = lesson('rust', '02', 'vars', ['hello']);
		const unlocked = lesson('rust', '01', 'hello');
		expect(nextLessonInOrder([locked, unlocked], new Set())).toBe(unlocked);
	});

	test('probe lessons are skipped even when first and unfinished', () => {
		const probe = lesson('rust', '04-functions', 'functions', [], true);
		const normal = lesson('rust', '05-structs', 'structs');
		expect(nextLessonInOrder([probe, normal], new Set())).toBe(normal);
		expect(nextLessonInOrder([probe], new Set())).toBeUndefined();
	});

	test('finishing a prerequisite concept lesson unlocks the dependent lesson', () => {
		const dependent = lesson('rust', '03-advanced', 'advanced', ['base']);
		const baseLesson = lesson('rust', '01-base', 'base');
		const other = lesson('rust', '04-other', 'other');
		const lessons = [dependent, baseLesson, other];
		expect(nextLessonInOrder(lessons, new Set())).toBe(baseLesson);
		const finishedBase = new Set([lessonKey('rust', '01-base')]);
		expect(nextLessonInOrder(lessons, finishedBase)).toBe(dependent);
	});

	test('a different lesson teaching the same prerequisite concept also unlocks the dependent lesson', () => {
		const dependent = lesson('rust', '03-advanced', 'advanced', ['base']);
		const baseLesson = lesson('rust', '01-base', 'base');
		const baseAlt = lesson('rust', '02-base-again', 'base');
		const lessons = [dependent, baseLesson, baseAlt];
		const finishedAlt = new Set([lessonKey('rust', '02-base-again')]);
		expect(nextLessonInOrder(lessons, finishedAlt)).toBe(dependent);
	});

	test('finished key of another track does not finish or unlock this track lesson', () => {
		const rustFirst = lesson('rust', '01', 'hello');
		const rustSecond = lesson('rust', '02', 'vars');
		expect(nextLessonInOrder([rustFirst, rustSecond], new Set(['go/01']))).toBe(rustFirst);
	});

	test('finishing a concept in another track does not unlock a dependent lesson here', () => {
		const dependent = lesson('rust', '02', 'advanced', ['base']);
		const goBase = lesson('go', '01', 'base');
		const fallback = lesson('rust', '03', 'other');
		const lessons = [dependent, goBase, fallback];
		const finishedGo = new Set([lessonKey('go', '01')]);
		expect(nextLessonInOrder(lessons, finishedGo)).toBe(fallback);
	});
});

describe('reviewStartIndex', () => {
	const opts = { finished: true, exam: false, probe: false };

	test('recall-first wins over an earlier predict', () => {
		const steps = [{ type: 'predict' }, { type: 'say' }, { type: 'recall' }];
		expect(reviewStartIndex(steps, opts)).toBe(2);
	});

	test('predict is the fallback when there is no recall', () => {
		const steps = [{ type: 'say' }, { type: 'predict' }, { type: 'quiz' }];
		expect(reviewStartIndex(steps, opts)).toBe(1);
	});

	test('no recall or predict gives -1', () => {
		const steps = [{ type: 'say' }, { type: 'quiz' }];
		expect(reviewStartIndex(steps, opts)).toBe(-1);
	});

	test('unfinished lesson gives -1', () => {
		const steps = [{ type: 'recall' }, { type: 'predict' }];
		expect(reviewStartIndex(steps, { finished: false, exam: false, probe: false })).toBe(-1);
	});

	test('exam gives -1', () => {
		const steps = [{ type: 'recall' }, { type: 'predict' }];
		expect(reviewStartIndex(steps, { finished: true, exam: true, probe: false })).toBe(-1);
	});

	test('probe gives -1', () => {
		const steps = [{ type: 'recall' }, { type: 'predict' }];
		expect(reviewStartIndex(steps, { finished: true, exam: false, probe: true })).toBe(-1);
	});
});

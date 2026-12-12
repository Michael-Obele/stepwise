import { describe, expect, test } from 'bun:test';
import { lastSubStageFor } from '../src/lib/progress/logic';

const ZEROS = { focus: 0, diagram: 0, trace: 0 };

describe('lastSubStageFor (backward-crossing landing)', () => {
	test('showCode lands on focus max', () => {
		expect(lastSubStageFor('showCode', { showCodeMax: 2 }, false)).toEqual({ focus: 2, diagram: 0, trace: 0 });
	});

	test('diagram lands on diagram max', () => {
		expect(lastSubStageFor('diagram', { diagramMaxStage: 3 }, false)).toEqual({ focus: 0, diagram: 3, trace: 0 });
	});

	test('trace with a pick lands on trace max, past the question frame', () => {
		expect(lastSubStageFor('trace', { traceMaxStage: 5, questionFrame: 2 }, true)).toEqual({ focus: 0, diagram: 0, trace: 5 });
	});

	test('trace without a pick lands on the question frame cap', () => {
		expect(lastSubStageFor('trace', { traceMaxStage: 5, questionFrame: 2 }, false)).toEqual({ focus: 0, diagram: 0, trace: 2 });
	});

	test('trace without a pick never lands past the max when questionFrame exceeds it', () => {
		expect(lastSubStageFor('trace', { traceMaxStage: 5, questionFrame: 9 }, false)).toEqual({ focus: 0, diagram: 0, trace: 5 });
	});

	test('other types land on zeros', () => {
		for (const type of ['say', 'predict', 'quiz', 'fill', 'edit', 'run', 'parsons', 'order', 'match', 'spotbug', 'recall', 'recap', undefined]) {
			expect(lastSubStageFor(type, { showCodeMax: 4, diagramMaxStage: 4, traceMaxStage: 4, questionFrame: 4 }, true)).toEqual(ZEROS);
		}
	});

	test('clamps negative and zero maxima defensively', () => {
		expect(lastSubStageFor('showCode', { showCodeMax: -3 }, false)).toEqual(ZEROS);
		expect(lastSubStageFor('showCode', { showCodeMax: 0 }, false)).toEqual(ZEROS);
		expect(lastSubStageFor('diagram', { diagramMaxStage: -1 }, false)).toEqual(ZEROS);
		expect(lastSubStageFor('trace', { traceMaxStage: -2, questionFrame: 3 }, true)).toEqual(ZEROS);
		expect(lastSubStageFor('trace', { traceMaxStage: 0, questionFrame: 0 }, false)).toEqual(ZEROS);
	});

	test('trace without a pick clamps a negative questionFrame to 0', () => {
		expect(lastSubStageFor('trace', { traceMaxStage: 5, questionFrame: -4 }, false)).toEqual(ZEROS);
	});

	test('missing maxima fall back to zeros', () => {
		expect(lastSubStageFor('showCode', {}, false)).toEqual(ZEROS);
		expect(lastSubStageFor('diagram', {}, false)).toEqual(ZEROS);
		expect(lastSubStageFor('trace', {}, true)).toEqual(ZEROS);
		expect(lastSubStageFor('trace', { traceMaxStage: 5 }, false)).toEqual(ZEROS);
	});
});

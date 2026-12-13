import { describe, expect, test } from 'bun:test';
import { canShowAnswer } from '../src/lib/progress/logic';

describe('canShowAnswer', () => {
	// attempts 0/1/2/3 x examMode on/off x alreadyCorrect true/false
	const cases: Array<{ attempts: number; examMode: boolean; alreadyCorrect: boolean; expected: boolean }> = [];
	for (const attempts of [0, 1, 2, 3]) {
		for (const examMode of [false, true]) {
			for (const alreadyCorrect of [false, true]) {
				cases.push({ attempts, examMode, alreadyCorrect, expected: attempts >= 2 && !examMode && !alreadyCorrect });
			}
		}
	}

	test('gate opens only at 2+ attempts, never in exam mode, never when already correct', () => {
		for (const c of cases) {
			expect(canShowAnswer(c)).toBe(c.expected);
		}
	});

	test('explicit boundary matrix', () => {
		expect(canShowAnswer({ attempts: 0, examMode: false, alreadyCorrect: false })).toBe(false);
		expect(canShowAnswer({ attempts: 1, examMode: false, alreadyCorrect: false })).toBe(false);
		expect(canShowAnswer({ attempts: 2, examMode: false, alreadyCorrect: false })).toBe(true);
		expect(canShowAnswer({ attempts: 3, examMode: false, alreadyCorrect: false })).toBe(true);
		expect(canShowAnswer({ attempts: 2, examMode: true, alreadyCorrect: false })).toBe(false);
		expect(canShowAnswer({ attempts: 3, examMode: true, alreadyCorrect: false })).toBe(false);
		expect(canShowAnswer({ attempts: 2, examMode: false, alreadyCorrect: true })).toBe(false);
		expect(canShowAnswer({ attempts: 3, examMode: false, alreadyCorrect: true })).toBe(false);
		expect(canShowAnswer({ attempts: 2, examMode: true, alreadyCorrect: true })).toBe(false);
	});
});

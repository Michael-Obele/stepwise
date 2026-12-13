import { describe, expect, test } from 'bun:test';
import { examResume } from '../src/lib/progress/logic';

const NOW = 1_700_000_000_000;
const LIMIT = 600;

describe('examResume', () => {
	test('fresh when no deadline was restored', () => {
		expect(examResume(null, NOW, LIMIT)).toEqual({ action: 'fresh', remainingSeconds: 600 });
	});

	test('resumes mid-window with ceil-rounded remaining seconds', () => {
		expect(examResume(NOW + 90_000, NOW, LIMIT)).toEqual({ action: 'resume', remainingSeconds: 90 });
		expect(examResume(NOW + 90_500, NOW, LIMIT)).toEqual({ action: 'resume', remainingSeconds: 91 });
		expect(examResume(NOW + 400, NOW, LIMIT)).toEqual({ action: 'resume', remainingSeconds: 1 });
	});

	test('expired at exactly now', () => {
		expect(examResume(NOW, NOW, LIMIT)).toEqual({ action: 'expired' });
	});

	test('expired when the deadline is in the past', () => {
		expect(examResume(NOW - 1, NOW, LIMIT)).toEqual({ action: 'expired' });
		expect(examResume(NOW - 3_600_000, NOW, LIMIT)).toEqual({ action: 'expired' });
	});

	test('far-future deadline clamps remaining time to the limit', () => {
		const result = examResume(NOW + 10 * 365 * 24 * 3600 * 1000, NOW, LIMIT);
		expect(result).toEqual({ action: 'resume', remainingSeconds: LIMIT });
		if (result.action === 'resume') expect(result.remainingSeconds).toBeLessThanOrEqual(LIMIT);
	});

	test('deadline exactly at the limit resumes with the full limit', () => {
		expect(examResume(NOW + LIMIT * 1000, NOW, LIMIT)).toEqual({ action: 'resume', remainingSeconds: LIMIT });
	});
});

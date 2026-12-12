import { describe, expect, test } from 'bun:test';
import {
	companionStatusDotClass,
	companionStatusPhrase,
	mapCompanionStatusKind,
	type CompanionHealthKind,
	type CompanionVerifyKind,
} from '../src/lib/runner/clientRun';

const healthKinds: CompanionHealthKind[] = ['ok', 'origin-not-allowed', 'unreachable'];
const verifyKinds: Array<CompanionVerifyKind | null> = [
	'ok',
	'unauthorized',
	'no-token',
	'origin-not-allowed',
	'outdated',
	'unreachable',
	null,
];

describe('mapCompanionStatusKind health-fail precedence', () => {
	test('origin-not-allowed health wins over every verify kind', () => {
		for (const verify of verifyKinds) {
			expect(mapCompanionStatusKind('origin-not-allowed', verify)).toBe('origin-not-allowed');
		}
	});

	test('unreachable health wins over every verify kind', () => {
		for (const verify of verifyKinds) {
			expect(mapCompanionStatusKind('unreachable', verify)).toBe('unreachable');
		}
	});
});

describe('mapCompanionStatusKind ok health', () => {
	test('maps every verify kind', () => {
		expect(mapCompanionStatusKind('ok', 'ok')).toBe('ok');
		expect(mapCompanionStatusKind('ok', 'unauthorized')).toBe('token-rejected');
		expect(mapCompanionStatusKind('ok', 'outdated')).toBe('outdated');
		expect(mapCompanionStatusKind('ok', 'no-token')).toBe('no-token');
		expect(mapCompanionStatusKind('ok', 'origin-not-allowed')).toBe('origin-not-allowed');
		expect(mapCompanionStatusKind('ok', 'unreachable')).toBe('unreachable');
	});

	test('null verify (never ran) maps to unknown', () => {
		expect(mapCompanionStatusKind('ok', null)).toBe('unknown');
		expect(mapCompanionStatusKind('ok')).toBe('unknown');
	});

	test('all health x verify pairs return a known kind', () => {
		const known = ['unknown', 'no-token', 'unreachable', 'origin-not-allowed', 'outdated', 'token-rejected', 'ok'];
		for (const health of healthKinds) {
			for (const verify of verifyKinds) {
				expect(known).toContain(mapCompanionStatusKind(health, verify));
			}
		}
	});
});

describe('companionStatusPhrase', () => {
	test('exact phrases', () => {
		expect(companionStatusPhrase('ok')).toBe('connected');
		expect(companionStatusPhrase('no-token')).toBe('no token saved');
		expect(companionStatusPhrase('unreachable')).toBe('not reachable');
		expect(companionStatusPhrase('origin-not-allowed')).toBe('origin blocked');
		expect(companionStatusPhrase('outdated')).toBe('update needed');
		expect(companionStatusPhrase('token-rejected')).toBe('token rejected');
		expect(companionStatusPhrase('unknown')).toBe('checking\u2026');
	});

	test('at most four words after the colon', () => {
		for (const kind of [...healthKinds.map((h) => mapCompanionStatusKind(h, 'ok')), 'no-token', 'outdated', 'token-rejected', 'unknown'] as const) {
			const summary = 'Companion: ' + companionStatusPhrase(kind);
			expect(summary.slice('Companion: '.length).trim().split(/\s+/).length).toBeLessThanOrEqual(4);
		}
	});
});

describe('companionStatusDotClass', () => {
	test('ok emerald, unknown neutral, problems amber', () => {
		expect(companionStatusDotClass('ok')).toBe('bg-emerald-500');
		expect(companionStatusDotClass('unknown')).toBe('bg-neutral-400');
		for (const kind of ['no-token', 'unreachable', 'origin-not-allowed', 'outdated', 'token-rejected'] as const) {
			expect(companionStatusDotClass(kind)).toBe('bg-amber-500');
		}
	});
});

import { afterEach, describe, expect, test } from 'bun:test';
import { classifyPairVerifyStatus, verifyCompanionToken } from '../src/lib/runner/clientRun';

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
});

function stubFetch(status: number, body: unknown): void {
	globalThis.fetch = (async () =>
		new Response(JSON.stringify(body), {
			status,
			headers: { 'content-type': 'application/json' },
		})) as typeof fetch;
}

describe('classifyPairVerifyStatus', () => {
	test('200 maps to ok', () => {
		expect(classifyPairVerifyStatus(200)).toBe('ok');
	});

	test('401 maps to unauthorized', () => {
		expect(classifyPairVerifyStatus(401)).toBe('unauthorized');
	});

	test('403 maps to origin-not-allowed', () => {
		expect(classifyPairVerifyStatus(403)).toBe('origin-not-allowed');
	});

	test('404 maps to outdated', () => {
		expect(classifyPairVerifyStatus(404)).toBe('outdated');
	});

	test('500 maps to outdated', () => {
		expect(classifyPairVerifyStatus(500)).toBe('outdated');
	});
});

describe('verifyCompanionToken classification (stubbed fetch, no live old bundle)', () => {
	test('no-token short-circuits without calling fetch', async () => {
		let called = false;
		globalThis.fetch = (async () => {
			called = true;
			throw new Error('fetch must not be called without a token');
		}) as typeof fetch;
		expect(await verifyCompanionToken(null)).toEqual({ kind: 'no-token', ok: false });
		expect(await verifyCompanionToken('  ')).toEqual({ kind: 'no-token', ok: false });
		expect(called).toBe(false);
	});

	test('200 with ok body returns ok and profiles', async () => {
		stubFetch(200, { ok: true, profiles: ['go-run', 'python-test'] });
		expect(await verifyCompanionToken('token-1234567890')).toEqual({
			kind: 'ok',
			ok: true,
			profiles: ['go-run', 'python-test'],
		});
	});

	test('401 returns unauthorized', async () => {
		stubFetch(401, { error: 'unauthorized' });
		expect(await verifyCompanionToken('wrong-token')).toEqual({ kind: 'unauthorized', ok: false });
	});

	test('403 returns origin-not-allowed with origin and configPath', async () => {
		stubFetch(403, {
			error: 'origin-not-allowed',
			message: 'Origin http://127.0.0.1:5200 is not in allowedOrigins in /home/test/companion.json',
			origin: 'http://127.0.0.1:5200',
			configPath: '/home/test/companion.json',
		});
		expect(await verifyCompanionToken('token-1234567890')).toEqual({
			kind: 'origin-not-allowed',
			ok: false,
			origin: 'http://127.0.0.1:5200',
			configPath: '/home/test/companion.json',
			message: 'Origin http://127.0.0.1:5200 is not in allowedOrigins in /home/test/companion.json',
		});
	});

	test('404 returns outdated (old bundle without /pair-verify)', async () => {
		stubFetch(404, { error: 'not-found' });
		expect(await verifyCompanionToken('token-1234567890')).toEqual({ kind: 'outdated', ok: false });
	});

	test('500 returns outdated', async () => {
		stubFetch(500, { error: 'server-error' });
		expect(await verifyCompanionToken('token-1234567890')).toEqual({ kind: 'outdated', ok: false });
	});
});

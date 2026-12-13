import { afterEach, describe, expect, test } from 'bun:test';
import { buildCompanionBaseUrl, classifyPairVerifyStatus, companionBaseUrl, defaultCompanionHost, getCompanionBaseUrl, getCompanionHost, isPrivateLanHost, normalizeCompanionHost, saveCompanionHost, verifyCompanionToken, COMPANION_HOST_KEY } from '../src/lib/runner/clientRun';

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
	// @ts-expect-error test cleanup: remove any localStorage stub installed below
	delete globalThis.localStorage;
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

describe('normalizeCompanionHost', () => {
	test('empty input falls back to loopback', () => {
		expect(normalizeCompanionHost('')).toBe('127.0.0.1');
		expect(normalizeCompanionHost('   ')).toBe('127.0.0.1');
	});

	test('accepts valid IPv4 addresses', () => {
		expect(normalizeCompanionHost('127.0.0.1')).toBe('127.0.0.1');
		expect(normalizeCompanionHost('0.0.0.0')).toBe('0.0.0.0');
		expect(normalizeCompanionHost('192.168.0.125')).toBe('192.168.0.125');
		expect(normalizeCompanionHost(' 10.0.0.2 ')).toBe('10.0.0.2');
	});

	test('accepts hostnames', () => {
		expect(normalizeCompanionHost('my-pc.local')).toBe('my-pc.local');
		expect(normalizeCompanionHost('example.com')).toBe('example.com');
		expect(normalizeCompanionHost('my-pc')).toBe('my-pc');
	});

	test('rejects scheme, path, port, spaces, credentials, brackets', () => {
		for (const bad of [
			'http://evil/x',
			'https://192.168.0.125',
			'192.168.0.125/path',
			'192.168.0.125:18923',
			'my host',
			'192.168. 0.125',
			'user@192.168.0.125',
			'user:pass@host',
			'[::1]',
			'::1',
			'http://127.0.0.1:5200',
		]) {
			expect(normalizeCompanionHost(bad)).toBeNull();
		}
	});

	test('rejects empty labels and bad labels', () => {
		for (const bad of ['a..b', '.host', 'host.', '-host', 'host-', 'a_b', '999.1.1.1', '1.2.3', '1.2.3.4.5']) {
			expect(normalizeCompanionHost(bad)).toBeNull();
		}
	});
});

describe('isPrivateLanHost / defaultCompanionHost', () => {
	test('private LAN addresses are recognised and default to themselves', () => {
		for (const host of ['192.168.0.125', '10.0.0.5', '172.16.0.1', '172.31.255.255', 'my-pc.local']) {
			expect(isPrivateLanHost(host)).toBe(true);
			expect(defaultCompanionHost(host)).toBe(host);
		}
	});

	test('non-LAN and loopback hostnames are not private LAN', () => {
		for (const host of [
			'172.32.0.1',
			'192.167.0.1',
			'stepws.netlify.app',
			'localhost',
			'127.0.0.1',
			'::1',
			'[::1]',
			'',
		]) {
			expect(isPrivateLanHost(host)).toBe(false);
		}
		expect(isPrivateLanHost(undefined as unknown as string)).toBe(false);
	});

	test('loopback and public page hostnames default to 127.0.0.1', () => {
		for (const host of [
			'localhost',
			'LOCALHOST',
			'127.0.0.1',
			'::1',
			'[::1]',
			'172.32.0.1',
			'192.167.0.1',
			'stepws.netlify.app',
			'',
		]) {
			expect(defaultCompanionHost(host)).toBe('127.0.0.1');
		}
	});
});

describe('buildCompanionBaseUrl', () => {
	test('defaults to loopback', () => {
		expect(buildCompanionBaseUrl()).toBe('http://127.0.0.1:18923');
		expect(buildCompanionBaseUrl(undefined, undefined)).toBe('http://127.0.0.1:18923');
		expect(buildCompanionBaseUrl(null, null)).toBe('http://127.0.0.1:18923');
		expect(buildCompanionBaseUrl('', '')).toBe('http://127.0.0.1:18923');
	});

	test('builds LAN URLs', () => {
		expect(buildCompanionBaseUrl('192.168.0.125', 18998)).toBe('http://192.168.0.125:18998');
		expect(buildCompanionBaseUrl('my-pc.local', '18923')).toBe('http://my-pc.local:18923');
		expect(buildCompanionBaseUrl('127.0.0.1', 18923)).toBe('http://127.0.0.1:18923');
	});

	test('invalid host falls back to loopback', () => {
		expect(buildCompanionBaseUrl('http://evil/x', 18923)).toBe('http://127.0.0.1:18923');
		expect(buildCompanionBaseUrl('bad host', 18998)).toBe('http://127.0.0.1:18998');
	});
});

describe('getCompanionBaseUrl / companionBaseUrl saved host', () => {
	test('without localStorage falls back to loopback', () => {
		// @ts-expect-error test env has no localStorage
		delete globalThis.localStorage;
		expect(getCompanionHost()).toBe('127.0.0.1');
		expect(getCompanionBaseUrl()).toBe('http://127.0.0.1:18923');
		expect(companionBaseUrl()).toBe('http://127.0.0.1:18923');
	});

	test('saved invalid host falls back to loopback; saved LAN host is used', () => {
		const store = new Map<string, string>();
		const stub = {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => void store.set(k, String(v)),
			removeItem: (k: string) => void store.delete(k),
		};
		// @ts-expect-error assigning a minimal localStorage stub for the test
		globalThis.localStorage = stub;
		store.set(COMPANION_HOST_KEY, 'http://evil/x');
		expect(getCompanionHost()).toBe('127.0.0.1');
		expect(getCompanionBaseUrl()).toBe('http://127.0.0.1:18923');
		store.set(COMPANION_HOST_KEY, '192.168.0.125');
		expect(getCompanionHost()).toBe('192.168.0.125');
		expect(getCompanionBaseUrl()).toBe('http://192.168.0.125:18923');
		saveCompanionHost('10.0.0.2');
		expect(store.get(COMPANION_HOST_KEY)).toBe('10.0.0.2');
		saveCompanionHost('bad host');
		expect(store.has(COMPANION_HOST_KEY)).toBe(false);
	});
});

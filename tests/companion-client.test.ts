import { afterEach, describe, expect, test } from 'bun:test';
import { buildCompanionBaseUrl, classifyPairVerifyStatus, companionAddressSpace, companionBaseUrl, companionFetch, companionHealth, companionHealthAt, decodePairPayload, defaultCompanionHost, encodePairPayload, getCompanionBaseUrl, getCompanionHost, isPrivateLanHost, mapCompanionStatusKind, normalizeCompanionHost, normalizeTunnelAddress, resetCompanionDemoMainCapabilityCache, runSnippet, saveCompanionHost, splitCompanionAddress, verifyCompanionToken, fetchCompanionDevices, formatDeviceLastSeen, COMPANION_HOST_KEY, COMPANION_TOKEN_KEY } from '../src/lib/runner/clientRun';
import type { RunResult } from '../src/lib/runner/profiles';

const originalFetch = globalThis.fetch;
const originalRequest = globalThis.Request;

afterEach(() => {
	resetCompanionDemoMainCapabilityCache();
	globalThis.fetch = originalFetch;
	globalThis.Request = originalRequest;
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
			'192.168.0.125/path',
			'192.168.0.125:18923',
			'my host',
			'192.168. 0.125',
			'user@192.168.0.125',
			'user:pass@host',
			'[::1]',
			'::1',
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

describe('normalizeCompanionHost https origins', () => {
	test('accepts https host and host:port and returns a canonical origin', () => {
		expect(normalizeCompanionHost('https://abc123.trycloudflare.com')).toBe(
			'https://abc123.trycloudflare.com',
		);
		expect(normalizeCompanionHost('https://Example.COM:8443')).toBe('https://example.com:8443');
		expect(normalizeCompanionHost('HTTPS://Example.com')).toBe('https://example.com');
		expect(normalizeCompanionHost(' https://192.168.0.125:18923 ')).toBe(
			'https://192.168.0.125:18923',
		);
		expect(normalizeCompanionHost('https://abc.example:443')).toBe('https://abc.example:443');
		expect(normalizeCompanionHost('https://abc.example/')).toBe('https://abc.example');
		expect(normalizeCompanionHost('https://abc.example:8443/')).toBe('https://abc.example:8443');
	});

	test('rejects https origins with path, query, hash, userinfo, bad port, or spaces', () => {
		for (const bad of [
			'https://abc.example/path',
			'https://abc.example//',
			'https://abc.example?x=1',
			'https://abc.example#frag',
			'https://user@abc.example',
			'https://abc.example:0',
			'https://abc.example:65536',
			'https://abc.example:abc',
			'https://abc.example:',
			'https://abc.example:80:90',
			'https://bad host.example',
			'https://',
			'https://a..b',
		]) {
			expect(normalizeCompanionHost(bad)).toBeNull();
		}
	});

	test('http origins become their bare host (port comes from the port field)', () => {
		expect(normalizeCompanionHost('http://192.168.0.125')).toBe('192.168.0.125');
		expect(normalizeCompanionHost('http://127.0.0.1:5200')).toBe('127.0.0.1');
		expect(normalizeCompanionHost('HTTP://my-pc.local:18923')).toBe('my-pc.local');
	});
});

describe('splitCompanionAddress', () => {
	test('carries the port out of an http origin', () => {
		expect(splitCompanionAddress('http://127.0.0.1:5200')).toEqual({
			host: '127.0.0.1',
			port: '5200',
		});
		expect(splitCompanionAddress('http://192.168.0.125')).toEqual({ host: '192.168.0.125' });
	});

	test('keeps the port inside an https origin', () => {
		expect(splitCompanionAddress('https://abc.example:8443')).toEqual({
			host: 'https://abc.example:8443',
		});
		expect(splitCompanionAddress('https://abc.example/')).toEqual({
			host: 'https://abc.example',
		});
	});

	test('bare host and empty input', () => {
		expect(splitCompanionAddress('my-pc.local')).toEqual({ host: 'my-pc.local' });
		expect(splitCompanionAddress('')).toEqual({ host: '127.0.0.1' });
	});

	test('invalid input is null', () => {
		expect(splitCompanionAddress('https://abc.example/x')).toBeNull();
		expect(splitCompanionAddress('bad host')).toBeNull();
	});
});

describe('normalizeTunnelAddress', () => {
	test('canonicalizes an https tunnel url and strips the trailing slash', () => {
		expect(normalizeTunnelAddress('https://my-machine.tail7ca934.ts.net/')).toBe(
			'https://my-machine.tail7ca934.ts.net',
		);
		expect(normalizeTunnelAddress('https://abc123.trycloudflare.com')).toBe(
			'https://abc123.trycloudflare.com',
		);
	});

	test('keeps an explicit https port', () => {
		expect(normalizeTunnelAddress('https://tunnel.example:8443')).toBe(
			'https://tunnel.example:8443',
		);
		expect(normalizeTunnelAddress('HTTPS://Example.COM:8443/')).toBe(
			'https://example.com:8443',
		);
	});

	test('treats a bare host as https and lowercases it', () => {
		expect(normalizeTunnelAddress('node.tail7ca934.ts.net')).toBe(
			'https://node.tail7ca934.ts.net',
		);
		expect(normalizeTunnelAddress('My-Machine.Tail7CA934.ts.net')).toBe(
			'https://my-machine.tail7ca934.ts.net',
		);
	});

	test('rejects http addresses', () => {
		expect(normalizeTunnelAddress('http://tunnel.example')).toBeNull();
		expect(normalizeTunnelAddress('http://192.168.1.20:18923')).toBeNull();
	});

	test('rejects garbage, spaces, and paths', () => {
		for (const bad of [
			'not a tunnel',
			'bad host.example',
			'https://tunnel.example/path',
			'https://tunnel.example?x=1',
			'https://user@tunnel.example',
			'ftp://tunnel.example',
			'https://',
		]) {
			expect(normalizeTunnelAddress(bad)).toBeNull();
		}
	});

	test('empty input is null', () => {
		expect(normalizeTunnelAddress('')).toBeNull();
		expect(normalizeTunnelAddress('   ')).toBeNull();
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

	test('https origin ignores the separate port argument', () => {
		expect(buildCompanionBaseUrl('https://abc123.trycloudflare.com', 18923)).toBe(
			'https://abc123.trycloudflare.com',
		);
		expect(buildCompanionBaseUrl('https://abc.example:8443', 18923)).toBe(
			'https://abc.example:8443',
		);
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
		saveCompanionHost('https://ABC.example:8443');
		expect(store.get(COMPANION_HOST_KEY)).toBe('https://abc.example:8443');
		expect(getCompanionHost()).toBe('https://abc.example:8443');
		expect(getCompanionBaseUrl()).toBe('https://abc.example:8443');
		saveCompanionHost('bad host');
		expect(store.has(COMPANION_HOST_KEY)).toBe(false);
	});
});

describe('demoMain companion capability gate and backstop', () => {
	interface RecordedCall {
		url: string;
		method: string;
		body: Record<string, unknown> | null;
	}

	function stubToken(): void {
		const store = new Map<string, string>([[COMPANION_TOKEN_KEY, 'token-1234567890']]);
		const stub = {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => void store.set(k, String(v)),
			removeItem: (k: string) => void store.delete(k),
		};
		// @ts-expect-error assigning a minimal localStorage stub for the test
		globalThis.localStorage = stub;
	}

	function stubHealthAndRun(options: {
		healthBody: unknown;
		runResult: RunResult;
	}): RecordedCall[] {
		const calls: RecordedCall[] = [];
		globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
			const isRequest = url instanceof Request;
			const urlString = isRequest ? url.url : String(url);
			const method = isRequest ? url.method : (init?.method ?? 'GET');
			let body: Record<string, unknown> | null = null;
			if (isRequest) {
				const text = await url.clone().text();
				if (text.length > 0) body = JSON.parse(text) as Record<string, unknown>;
			} else if (typeof init?.body === 'string') {
				body = JSON.parse(init.body) as Record<string, unknown>;
			}
			calls.push({ url: urlString, method, body });
			const payload = urlString.endsWith('/health') ? options.healthBody : options.runResult;
			return new Response(JSON.stringify(payload), {
				status: 200,
				headers: { 'content-type': 'application/json' },
			});
		}) as typeof fetch;
		return calls;
	}

	const serverResult: RunResult = { kind: 'ran', stdout: 'via server', stderr: '', ms: 1 };

	test('(a) demoMain run + health without demoMain: /run NOT called, server result returned', async () => {
		resetCompanionDemoMainCapabilityCache();
		stubToken();
		const calls = stubHealthAndRun({
			healthBody: { ok: true, profiles: ['rust-run'] },
			runResult: { kind: 'ran', stdout: 'via companion', stderr: '', ms: 1 },
		});
		let serverCalls = 0;
		const outcome = await runSnippet({
			profile: 'rust-run',
			code: 'pub fn twice(x: i32) -> i32 { x * 2 }',
			demoMain: 'fn main() { println!("{}", stepwise_tmp::twice(2)); }',
			submitToServer: async () => {
				serverCalls++;
				return serverResult;
			},
		});
		expect(outcome.via).toBe('Ran via app server');
		expect(outcome.result).toEqual(serverResult);
		expect(serverCalls).toBe(1);
		expect(calls.filter((c) => c.url.endsWith('/health'))).toHaveLength(1);
		expect(calls.filter((c) => c.url.endsWith('/run'))).toHaveLength(0);
	});

	test('(b) health demoMain:true: /run called with demoMain in body, companion result used', async () => {
		resetCompanionDemoMainCapabilityCache();
		stubToken();
		const calls = stubHealthAndRun({
			healthBody: { ok: true, profiles: ['rust-run'], demoMain: true },
			runResult: { kind: 'ran', stdout: 'via companion', stderr: '', ms: 2 },
		});
		const outcome = await runSnippet({
			profile: 'rust-run',
			code: 'pub fn twice(x: i32) -> i32 { x * 2 }',
			demoMain: 'fn main() { println!("4"); }',
			submitToServer: async () => {
				throw new Error('server must not be called');
			},
		});
		expect(outcome.via).toBe('Ran via companion');
		expect(outcome.result).toEqual({ kind: 'ran', stdout: 'via companion', stderr: '', ms: 2 });
		expect(calls.map((c) => c.url.split('/').pop())).toEqual(['health', 'run']);
		const runCall = calls.find((c) => c.url.endsWith('/run'));
		expect(runCall?.method).toBe('POST');
		expect(runCall?.body?.profile).toBe('rust-run');
		expect(runCall?.body?.demoMain).toBe('fn main() { println!("4"); }');
	});

	test('(c) backstop: capable health but ran+E0601 (rust) falls back to server result', async () => {
		resetCompanionDemoMainCapabilityCache();
		stubToken();
		const calls = stubHealthAndRun({
			healthBody: { ok: true, profiles: ['rust-run'], demoMain: true },
			runResult: {
				kind: 'ran',
				stdout: '',
				stderr: "error[E0601]: `main` function not found in crate `stepwise_tmp`",
				ms: 3,
			},
		});
		let serverCalls = 0;
		const outcome = await runSnippet({
			profile: 'rust-run',
			code: 'pub fn twice(x: i32) -> i32 { x * 2 }',
			demoMain: 'fn main() {}',
			submitToServer: async () => {
				serverCalls++;
				return serverResult;
			},
		});
		expect(calls.filter((c) => c.url.endsWith('/run'))).toHaveLength(1);
		expect(serverCalls).toBe(1);
		expect(outcome.via).toBe('Ran via app server');
		expect(outcome.result).toEqual(serverResult);
	});

	test('(c2) backstop: capable health but go missing-main falls back to server result', async () => {
		resetCompanionDemoMainCapabilityCache();
		stubToken();
		const calls = stubHealthAndRun({
			healthBody: { ok: true, profiles: ['go-run'], demoMain: true },
			runResult: {
				kind: 'ran',
				stdout: '',
				stderr: './main.go:3:7: function main is undeclared in the main package',
				ms: 3,
			},
		});
		let serverCalls = 0;
		const outcome = await runSnippet({
			profile: 'go-run',
			code: 'package foo\nfunc Twice(x int) int { return x * 2 }',
			demoMain: 'package main\nfunc main() {}',
			submitToServer: async () => {
				serverCalls++;
				return serverResult;
			},
		});
		expect(calls.filter((c) => c.url.endsWith('/run'))).toHaveLength(1);
		expect(serverCalls).toBe(1);
		expect(outcome.via).toBe('Ran via app server');
		expect(outcome.result).toEqual(serverResult);
	});

	test('(d) non-demo run never calls /health', async () => {
		resetCompanionDemoMainCapabilityCache();
		stubToken();
		const calls = stubHealthAndRun({
			healthBody: { ok: true, profiles: ['go-run'], demoMain: true },
			runResult: { kind: 'ran', stdout: 'via companion', stderr: '', ms: 1 },
		});
		const outcome = await runSnippet({
			profile: 'go-run',
			code: 'package main\nfunc main() { println("hi") }',
			submitToServer: async () => {
				throw new Error('server must not be called');
			},
		});
		expect(outcome.via).toBe('Ran via companion');
		expect(calls.filter((c) => c.url.endsWith('/health'))).toHaveLength(0);
		expect(calls.filter((c) => c.url.endsWith('/run'))).toHaveLength(1);
	});

	test('companionHealth parses demoMain capability (true only when body.demoMain === true)', async () => {
		stubFetch(200, { ok: true, profiles: ['rust-run'], demoMain: true });
		expect(await companionHealth()).toEqual({
			kind: 'ok',
			ok: true,
			profiles: ['rust-run'],
			demoMain: true,
			lanAddresses: [],
		});
		stubFetch(200, { ok: true, profiles: ['rust-run'] });
		expect(await companionHealth()).toEqual({
			kind: 'ok',
			ok: true,
			profiles: ['rust-run'],
			demoMain: false,
			lanAddresses: [],
		});
	});

	test('companionHealthAt parses lanAddresses, filtering non-strings', async () => {
		stubFetch(200, {
			ok: true,
			profiles: ['rust-run'],
			demoMain: true,
			lanAddresses: ['192.168.1.20', 42, null, '10.0.0.5'],
		});
		expect(await companionHealthAt('http://127.0.0.1:18923')).toEqual({
			kind: 'ok',
			ok: true,
			profiles: ['rust-run'],
			demoMain: true,
			lanAddresses: ['192.168.1.20', '10.0.0.5'],
		});
	});

	test('mapCompanionStatusKind: ok health without demoMain is outdated; capable/unknown-arg keep old mapping', () => {
		expect(mapCompanionStatusKind('ok', 'ok', false)).toBe('outdated');
		expect(mapCompanionStatusKind('ok', null, false)).toBe('outdated');
		expect(mapCompanionStatusKind('ok', 'ok', true)).toBe('ok');
		expect(mapCompanionStatusKind('ok', 'ok')).toBe('ok');
		expect(mapCompanionStatusKind('unreachable', 'ok', false)).toBe('unreachable');
		expect(mapCompanionStatusKind('origin-not-allowed', 'ok', false)).toBe('origin-not-allowed');
	});
});

describe('pair payload encode/decode', () => {
	test('round-trips a unicode token and candidate addresses as base64url', () => {
		const payload = {
			t: 'tökén-✓-秘密',
			a: ['http://192.168.1.20:18923', 'https://tunnel.example'],
		};
		const encoded = encodePairPayload(payload);
		expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
		expect(decodePairPayload(encoded)).toEqual(payload);
	});

	test('garbage decodes to null', () => {
		expect(decodePairPayload('!!!not-base64!!!')).toBeNull();
		expect(decodePairPayload('aGVsbG8')).toBeNull();
		expect(decodePairPayload('')).toBeNull();
	});

	test('empty candidate list and empty token decode to null', () => {
		expect(decodePairPayload(encodePairPayload({ t: 'tok', a: [] }))).toBeNull();
		expect(decodePairPayload(encodePairPayload({ t: '', a: ['http://127.0.0.1:18923'] }))).toBeNull();
	});
});

describe('companionAddressSpace', () => {
	test('loopback hosts are loopback', () => {
		expect(companionAddressSpace('http://127.0.0.1:18923/health')).toBe('loopback');
		expect(companionAddressSpace('http://localhost:18923/health')).toBe('loopback');
		expect(companionAddressSpace('http://[::1]:18923/health')).toBe('loopback');
	});

	test('private LAN hosts are local', () => {
		expect(companionAddressSpace('http://192.168.1.20:18923/health')).toBe('local');
		expect(companionAddressSpace('http://10.0.0.5:18923/health')).toBe('local');
	});

	test('https tunnels, public IPs, and invalid URLs declare no space', () => {
		expect(companionAddressSpace('https://tunnel.example/health')).toBeUndefined();
		expect(companionAddressSpace('http://8.8.8.8:18923/health')).toBeUndefined();
		expect(companionAddressSpace('not a url')).toBeUndefined();
	});
});

describe('companionFetch', () => {
	// Bun's Request drops targetAddressSpace, so capture it on a subclass
	// instance for the assertion; browsers expose it natively.
	function stubCapturingRequest(): { calls: unknown[]; constructed: () => number } {
		let constructed = 0;
		class CapturingRequest extends originalRequest {
			targetAddressSpace?: string;
			constructor(input: RequestInfo | URL, init?: RequestInit) {
				super(input, init);
				constructed++;
				this.targetAddressSpace = (
					init as { targetAddressSpace?: string } | undefined
				)?.targetAddressSpace;
			}
		}
		globalThis.Request = CapturingRequest as typeof Request;
		const calls: unknown[] = [];
		globalThis.fetch = (async (input: unknown) => {
			calls.push(input);
			return new Response(JSON.stringify({ ok: true }), {
				status: 200,
				headers: { 'content-type': 'application/json' },
			});
		}) as typeof fetch;
		return { calls, constructed: () => constructed };
	}

	test('loopback url fetches a Request declaring the loopback space', async () => {
		const { calls, constructed } = stubCapturingRequest();
		const response = await companionFetch('http://127.0.0.1:18923/health');
		expect(response.ok).toBe(true);
		expect(constructed()).toBe(1);
		expect(calls).toHaveLength(1);
		const request = calls[0] as Request & { targetAddressSpace?: string };
		expect(request instanceof originalRequest).toBe(true);
		expect(request.targetAddressSpace).toBe('loopback');
		expect(request.url).toBe('http://127.0.0.1:18923/health');
	});

	test('loopback url falls back to plain fetch when Request drops targetAddressSpace', async () => {
		globalThis.Request = originalRequest;
		const calls: unknown[] = [];
		globalThis.fetch = (async (input: unknown) => {
			calls.push(input);
			return new Response(JSON.stringify({ ok: true }), { status: 200 });
		}) as typeof fetch;
		const response = await companionFetch('http://127.0.0.1:18923/health');
		expect(response.ok).toBe(true);
		expect(calls).toHaveLength(1);
		expect(typeof calls[0]).toBe('string');
		expect(calls[0]).toBe('http://127.0.0.1:18923/health');
	});

	test('https tunnel url uses plain fetch with the string url, no Request', async () => {
		const { calls, constructed } = stubCapturingRequest();
		const response = await companionFetch('https://tunnel.example/health');
		expect(response.ok).toBe(true);
		expect(constructed()).toBe(0);
		expect(calls).toHaveLength(1);
		expect(typeof calls[0]).toBe('string');
		expect(calls[0]).toBe('https://tunnel.example/health');
	});
});

describe('fetchCompanionDevices', () => {
	interface RecordedDeviceCall {
		url: string;
		token: string | null;
	}

	// Handles both companionFetch shapes: a Request (loopback space declared)
	// and a plain (url, init) call.
	function stubDevicesFetch(status: number, body: unknown): RecordedDeviceCall[] {
		const calls: RecordedDeviceCall[] = [];
		globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
			const isRequest = input instanceof Request;
			const url = isRequest ? input.url : String(input);
			const headers = isRequest ? input.headers : new Headers(init?.headers);
			calls.push({ url, token: headers.get('x-stepwise-token') });
			return new Response(JSON.stringify(body), {
				status,
				headers: { 'content-type': 'application/json' },
			});
		}) as typeof fetch;
		return calls;
	}

	const validDevice = {
		id: 'dev-1',
		origin: 'https://stepws.example',
		kind: 'mobile',
		label: 'Phone · Android',
		userAgent: 'Mozilla/5.0 (Linux; Android 16)',
		firstSeen: 1000,
		lastSeen: 2000,
	};

	test('happy path sends the token header and returns parsed devices', async () => {
		const calls = stubDevicesFetch(200, { devices: [validDevice] });
		const devices = await fetchCompanionDevices('http://127.0.0.1:18923', 'token-1234567890');
		expect(devices).toEqual([validDevice]);
		expect(calls).toEqual([{ url: 'http://127.0.0.1:18923/devices', token: 'token-1234567890' }]);
	});

	test('wrong status returns null', async () => {
		stubDevicesFetch(401, { error: 'unauthorized' });
		expect(await fetchCompanionDevices('https://tunnel.example', 'wrong-token')).toBeNull();
	});

	test('missing token returns null without calling fetch', async () => {
		let called = false;
		globalThis.fetch = (async () => {
			called = true;
			throw new Error('fetch must not be called without a token');
		}) as typeof fetch;
		expect(await fetchCompanionDevices('https://tunnel.example', null)).toBeNull();
		expect(await fetchCompanionDevices('https://tunnel.example', '   ')).toBeNull();
		expect(called).toBe(false);
	});

	test('malformed entries are filtered and unknown kinds coerced', async () => {
		stubDevicesFetch(200, {
			devices: [
				validDevice,
				{ id: 'dev-2', origin: 'https://x.example', lastSeen: 5 },
				{ id: 'dev-3', label: 'Bad time', origin: 'https://x.example', lastSeen: 'recently' },
				{ label: 'No id', origin: 'https://x.example', lastSeen: 5 },
				'not-an-object',
				{ id: 'dev-4', label: 'Odd kind', origin: 'https://x.example', kind: 'fridge', lastSeen: 7 },
			],
		});
		const devices = await fetchCompanionDevices('https://tunnel.example', 'token-1234567890');
		expect(devices).toEqual([
			validDevice,
			{ id: 'dev-4', origin: 'https://x.example', kind: 'unknown', label: 'Odd kind', userAgent: '', firstSeen: 7, lastSeen: 7 },
		]);
	});
});

describe('formatDeviceLastSeen', () => {
	const now = 1_700_000_000_000;
	test('under a minute is just now', () => {
		expect(formatDeviceLastSeen(now - 30_000, now)).toBe('just now');
	});
	test('minutes', () => {
		expect(formatDeviceLastSeen(now - 5 * 60_000, now)).toBe('5m ago');
		expect(formatDeviceLastSeen(now - 60_000, now)).toBe('1m ago');
	});
	test('hours', () => {
		expect(formatDeviceLastSeen(now - 2 * 3_600_000, now)).toBe('2h ago');
	});
	test('days', () => {
		expect(formatDeviceLastSeen(now - 3 * 86_400_000, now)).toBe('3d ago');
	});
});

import { describe, expect, mock, test } from 'bun:test';

// loopback.ts imports getRequestEvent from '$app/server', which plain
// bun:test cannot resolve outside SvelteKit. Mock it before importing;
// only the pure hostname/url predicates are exercised here.
mock.module('$app/server', () => ({
	getRequestEvent: () => {
		throw new Error('no request event in tests');
	},
}));

const { isLoopbackClientAddress, isLoopbackHostname, isLoopbackRequestAllowed, isLoopbackRequestUrl } = await import('../src/lib/runner/loopback');

describe('isLoopbackHostname', () => {
	for (const host of ['localhost', '127.0.0.1', '::1', '[::1]']) {
		test('true for ' + host, () => {
			expect(isLoopbackHostname(host)).toBe(true);
		});
	}

	for (const host of ['evil.com', 'localhost.evil.com', '127.1.2.3.evil', '', '   ']) {
		test('false for ' + JSON.stringify(host), () => {
			expect(isLoopbackHostname(host)).toBe(false);
		});
	}
});

describe('isLoopbackRequestUrl', () => {
	for (const url of [
		'http://localhost:5200/',
		'http://localhost:5200/run?profile=go-run',
		'http://127.0.0.1:5200/',
		'http://[::1]:5200/',
	]) {
		test('true for ' + url, () => {
			expect(isLoopbackRequestUrl(url)).toBe(true);
		});
	}

	for (const url of [
		'http://192.168.0.125:5200/',
		'https://evil.example/',
		'http://localhost.evil.example/',
		'not a url',
		'',
	]) {
		test('false for ' + JSON.stringify(url), () => {
			expect(isLoopbackRequestUrl(url)).toBe(false);
		});
	}
});

describe('isLoopbackClientAddress', () => {
	for (const addr of ['127.0.0.1', '127.0.0.53', '::1', '[::1]', '::ffff:127.0.0.1', 'localhost']) {
		test('true for ' + addr, () => {
			expect(isLoopbackClientAddress(addr)).toBe(true);
		});
	}

	for (const addr of ['192.168.0.125', '8.8.8.8', '::ffff:192.168.0.1', 'fe80::1', '127.evil.example', '', '999.0.0.1']) {
		test('false for ' + JSON.stringify(addr), () => {
			expect(isLoopbackClientAddress(addr)).toBe(false);
		});
	}
});

describe('isLoopbackRequestAllowed', () => {
	test('loopback client address passes with a loopback URL', () => {
		expect(isLoopbackRequestAllowed('127.0.0.1', 'http://localhost:5200/')).toBe(true);
		expect(isLoopbackRequestAllowed('::1', 'http://[::1]:5200/')).toBe(true);
	});

	test('non-loopback client address fails even with a localhost Host', () => {
		expect(isLoopbackRequestAllowed('192.168.1.20', 'http://localhost:5200/')).toBe(false);
		expect(isLoopbackRequestAllowed('8.8.8.8', 'http://127.0.0.1:5200/')).toBe(false);
	});

	test('missing client address falls back to the URL-host check alone', () => {
		expect(isLoopbackRequestAllowed(undefined, 'http://localhost:5200/')).toBe(true);
		expect(isLoopbackRequestAllowed(null, 'http://127.0.0.1:5200/')).toBe(true);
		expect(isLoopbackRequestAllowed('', 'http://localhost:5200/')).toBe(true);
		expect(isLoopbackRequestAllowed(undefined, 'https://evil.example/')).toBe(false);
	});
});

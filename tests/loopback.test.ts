import { describe, expect, mock, test } from 'bun:test';

// loopback.ts imports getRequestEvent from '$app/server', which plain
// bun:test cannot resolve outside SvelteKit. Mock it before importing;
// only the pure hostname/url predicates are exercised here.
mock.module('$app/server', () => ({
	getRequestEvent: () => {
		throw new Error('no request event in tests');
	},
}));

const { isLoopbackHostname, isLoopbackRequestUrl } = await import('../src/lib/runner/loopback');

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

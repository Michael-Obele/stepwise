import { describe, expect, test } from 'bun:test';
import { safeHttpsUrl, safeSources, shortSourceLabel } from '../src/lib/content/sourceHref';

describe('safeHttpsUrl', () => {
	test('accepts an https URL and returns its normalized href', () => {
		expect(safeHttpsUrl('https://doc.rust-lang.org/book/x.html')).toBe('https://doc.rust-lang.org/book/x.html');
	});

	test('rejects non-https schemes', () => {
		expect(safeHttpsUrl('javascript:alert(1)')).toBeNull();
		expect(safeHttpsUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
		expect(safeHttpsUrl('http://example.com')).toBeNull();
	});

	test('rejects protocol-relative, relative, empty and malformed values', () => {
		expect(safeHttpsUrl('//evil.example/x')).toBeNull();
		expect(safeHttpsUrl('/relative')).toBeNull();
		expect(safeHttpsUrl('')).toBeNull();
		expect(safeHttpsUrl('https://')).toBeNull();
	});
});

describe('safeSources', () => {
	test('filters a mixed list to https entries, preserving order', () => {
		expect(
			safeSources([
				'https://doc.rust-lang.org/book/x.html',
				'javascript:alert(1)',
				'http://example.com',
				'https://go.dev/doc/',
				'//evil.example/x',
			]),
		).toEqual([
			{ href: 'https://doc.rust-lang.org/book/x.html', label: 'doc.rust-lang.org/book/x.html' },
			{ href: 'https://go.dev/doc/', label: 'go.dev/doc' },
		]);
	});

	test('undefined sources give an empty list', () => {
		expect(safeSources(undefined)).toEqual([]);
	});
});

describe('shortSourceLabel', () => {
	test('returns host plus pathname', () => {
		expect(shortSourceLabel('https://doc.rust-lang.org/book/x.html')).toBe('doc.rust-lang.org/book/x.html');
	});

	test('trims a trailing slash from the pathname', () => {
		expect(shortSourceLabel('https://go.dev/doc/')).toBe('go.dev/doc');
		expect(shortSourceLabel('https://go.dev/')).toBe('go.dev');
	});

	test('fallback strips the protocol for invalid input', () => {
		expect(shortSourceLabel('https://')).toBe('');
		expect(shortSourceLabel('not a url/')).toBe('not a url');
	});
});

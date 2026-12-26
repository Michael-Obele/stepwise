import { describe, expect, test } from 'bun:test';
import { highlightCode } from '../src/lib/components/hooks/highlighter';

describe('client highlighter language resolution', () => {
	test('resolves track languages, aliases and profile suffixes to token lines', async () => {
		for (const lang of ['go', 'rust', 'dart', 'ts', 'golang', 'rs', 'c++', 'go-run', 'dart-test']) {
			const lines = await highlightCode('fn main() {}', lang);
			expect(lines, lang).not.toBeNull();
			expect(lines?.[0]?.length, lang).toBeGreaterThan(0);
		}
	});

	test('returns null for unknown and empty languages', async () => {
		expect(await highlightCode('x = 1', 'not-a-language')).toBeNull();
		expect(await highlightCode('x = 1', '')).toBeNull();
	});
});

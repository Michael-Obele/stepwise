import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOVED, resolveMovedTarget } from '../src/routes/setup/hashMap';

const ROUTE_FILES: Record<string, string> = {
	'/setup': 'src/routes/setup/+page.svelte',
	'/setup/run': 'src/routes/setup/run/+page.svelte',
	'/setup/build': 'src/routes/setup/build/+page.svelte',
	'/setup/help': 'src/routes/setup/help/+page.svelte'
};

const sourceOf = (path: string): string => readFileSync(join(process.cwd(), ROUTE_FILES[path]), 'utf8');

// Concrete ids of one prefix, read from the page that renders them.
const idsWithPrefix = (path: string, prefix: string): string[] => [
	...sourceOf(path).matchAll(new RegExp(`id="(${prefix}[^"]+)"`, 'g'))
].map((match) => match[1]);

describe('setup hash map', () => {
	for (const [hash, target] of Object.entries(MOVED)) {
		test(`#${hash} points at a real target (${target})`, () => {
			const [path, id] = target.split('#');
			expect(ROUTE_FILES[path]).toBeDefined();
			if (id) expect(sourceOf(path)).toContain(`id="${id}"`);
		});
	}

	test('#start and #read-heading stay on the hub', () => {
		expect(resolveMovedTarget('#start')).toBeNull();
		expect(resolveMovedTarget('#read-heading')).toBeNull();
	});

	test('unknown sections do not redirect', () => {
		expect(resolveMovedTarget('#not-a-section')).toBeNull();
	});
});

describe('setup hash map prefixes', () => {
	const toolchainIds = idsWithPrefix('/setup/run', 'toolchain-');
	const troubleIds = idsWithPrefix('/setup/help', 'trouble-');

	test('the destination pages do render prefixed ids', () => {
		expect(toolchainIds.length).toBeGreaterThan(0);
		expect(troubleIds.length).toBeGreaterThan(0);
	});

	for (const id of toolchainIds) {
		test(`#${id} routes to the run page`, () => {
			expect(resolveMovedTarget(`#${id}`)).toBe(`/setup/run#${id}`);
		});
	}

	for (const id of troubleIds) {
		test(`#${id} routes to the help page`, () => {
			expect(resolveMovedTarget(`#${id}`)).toBe(`/setup/help#${id}`);
		});
	}

	test('the short trouble alias routes to the help page', () => {
		expect(resolveMovedTarget('#trouble-companion-is-not-reachable')).toBe(
			'/setup/help#trouble-companion-is-not-reachable'
		);
	});
});

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	isInsideRootRealpath,
	readTargetEscapesRoot,
	writeTargetEscapesRoot,
} from '../src/lib/content/pathSafety';

describe('isInsideRootRealpath', () => {
	const root = '/tmp/example-root';

	test('root itself is inside', () => {
		expect(isInsideRootRealpath(root, root)).toBe(true);
	});

	test('direct child is inside', () => {
		expect(isInsideRootRealpath(root, root + '/track.json')).toBe(true);
	});

	test('deep descendant is inside', () => {
		expect(isInsideRootRealpath(root, root + '/go/modules/core/lessons/x.json')).toBe(true);
	});

	test('sibling sharing the root name as a prefix is outside', () => {
		expect(isInsideRootRealpath(root, '/tmp/example-root-other/track.json')).toBe(false);
		expect(isInsideRootRealpath(root, '/tmp/example-root2')).toBe(false);
	});

	test('parent and unrelated paths are outside', () => {
		expect(isInsideRootRealpath(root, '/tmp')).toBe(false);
		expect(isInsideRootRealpath(root, '/tmp/example')).toBe(false);
		expect(isInsideRootRealpath(root, '/etc/passwd')).toBe(false);
	});
});

describe('writeTargetEscapesRoot / readTargetEscapesRoot (real symlinks)', () => {
	let base: string;
	let rootReal: string;
	let outsideReal: string;

	beforeAll(async () => {
		base = await mkdtemp(join(tmpdir(), 'stepwise-pathsafety-'));
		const root = join(base, 'root');
		const outside = join(base, 'outside');
		await mkdir(join(root, 'sub'), { recursive: true });
		await mkdir(outside, { recursive: true });

		await writeFile(join(root, 'real.txt'), 'inside');
		await writeFile(join(outside, 'secret.txt'), 'outside');

		// Symlinked target file pointing inside the root.
		await symlink(join(root, 'real.txt'), join(root, 'link-inside.txt'));
		// Symlinked target file pointing outside the root.
		await symlink(join(outside, 'secret.txt'), join(root, 'link-outside.txt'));
		// Symlinked parent directory pointing outside the root.
		await symlink(outside, join(root, 'dirlink-outside'));
		// Dangling symlink inside the root.
		await symlink(join(root, 'no-such-target.txt'), join(root, 'dangling.txt'));

		rootReal = await realpath(root);
		outsideReal = await realpath(outside);
		expect(rootReal).not.toBe(outsideReal);
	});

	afterAll(async () => {
		await rm(base, { recursive: true, force: true });
	});

	const rootPath = (...parts: string[]) => join(base, 'root', ...parts);

	describe('writeTargetEscapesRoot', () => {
		test('normal existing file inside the root is writable', async () => {
			expect(await writeTargetEscapesRoot(rootReal, rootPath('real.txt'))).toBe(false);
		});

		test('missing target with an existing inside parent is writable', async () => {
			expect(await writeTargetEscapesRoot(rootReal, rootPath('sub', 'new-lesson.json'))).toBe(false);
		});

		test('symlinked target file is refused even when it points inside', async () => {
			expect(await writeTargetEscapesRoot(rootReal, rootPath('link-inside.txt'))).toBe(true);
		});

		test('symlinked target file pointing outside is refused', async () => {
			expect(await writeTargetEscapesRoot(rootReal, rootPath('link-outside.txt'))).toBe(true);
		});

		test('symlinked parent directory to outside is refused', async () => {
			expect(await writeTargetEscapesRoot(rootReal, rootPath('dirlink-outside', 'evil.txt'))).toBe(true);
		});

		test('target lexically inside a sibling root is refused', async () => {
			const sibling = join(base, 'root-other');
			await mkdir(sibling, { recursive: true });
			expect(await writeTargetEscapesRoot(rootReal, join(sibling, 'x.txt'))).toBe(true);
		});
	});

	describe('readTargetEscapesRoot', () => {
		test('symlink to outside the root escapes', async () => {
			expect(await readTargetEscapesRoot(rootReal, rootPath('link-outside.txt'))).toBe(true);
		});

		test('symlink to inside the root does not escape', async () => {
			expect(await readTargetEscapesRoot(rootReal, rootPath('link-inside.txt'))).toBe(false);
		});

		test('missing file does not escape', async () => {
			expect(await readTargetEscapesRoot(rootReal, rootPath('missing.txt'))).toBe(false);
		});

		test('dangling symlink does not escape', async () => {
			expect(await readTargetEscapesRoot(rootReal, rootPath('dangling.txt'))).toBe(false);
		});

		test('regular file inside the root does not escape', async () => {
			expect(await readTargetEscapesRoot(rootReal, rootPath('real.txt'))).toBe(false);
		});

		test('regular file outside the root is not a symlink escape', async () => {
			// By contract only a symlink whose realpath escapes counts here;
			// the lexical parent check in the loader is the other half.
			expect(await readTargetEscapesRoot(rootReal, join(base, 'outside', 'secret.txt'))).toBe(false);
		});
	});
});

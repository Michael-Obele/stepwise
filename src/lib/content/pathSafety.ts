import { lstat, realpath } from 'node:fs/promises';
import { dirname, sep } from 'node:path';

/**
 * Shared symlink-escape checks for content-root paths (Forge F3). All three
 * sites (companion import write, import-pack CLI write, loader read) resolve
 * the content root with realpath first, then ask these helpers instead of
 * trusting the lexical path: a symlinked parent segment or a symlinked
 * target file can otherwise point outside the root while the joined path
 * still looks inside it.
 */

/** True when candidateReal is rootReal itself or inside it (both realpaths). */
export function isInsideRootRealpath(rootReal: string, candidateReal: string): boolean {
	return candidateReal === rootReal || candidateReal.startsWith(rootReal + sep);
}

/** True when path exists (per lstat, so a dangling link counts) as a symlink. */
export async function isSymlinkFile(path: string): Promise<boolean> {
	try {
		return (await lstat(path)).isSymbolicLink();
	} catch {
		return false;
	}
}

/**
 * Write-side check: true when writing to targetAbs must be refused. Refuse
 * when any parent directory realpath escapes the root, when the target file
 * itself is a symlink (writeFile would follow it), or when the target's
 * final realpath (when it exists) escapes the root. Callers mkdir the parent
 * first, as before, so the parent realpath exists.
 */
export async function writeTargetEscapesRoot(rootReal: string, targetAbs: string): Promise<boolean> {
	const parentReal = await realpath(dirname(targetAbs));
	if (!isInsideRootRealpath(rootReal, parentReal)) return true;
	if (await isSymlinkFile(targetAbs)) return true;
	try {
		const finalReal = await realpath(targetAbs);
		if (!isInsideRootRealpath(rootReal, finalReal)) return true;
	} catch {
		// Target does not exist yet; the parent and symlink checks above stand.
	}
	return false;
}

/**
 * Read-side check: true when fileAbs is a symlink whose realpath escapes the
 * root, so the loader must not open it. A missing file is not an escape (the
 * caller's read produces the usual not-found error), and a symlink to a file
 * inside the root stays readable.
 */
export async function readTargetEscapesRoot(rootReal: string, fileAbs: string): Promise<boolean> {
	if (!(await isSymlinkFile(fileAbs))) return false;
	try {
		const finalReal = await realpath(fileAbs);
		return !isInsideRootRealpath(rootReal, finalReal);
	} catch {
		// Dangling symlink: nothing readable there; let the read fail normally.
		return false;
	}
}

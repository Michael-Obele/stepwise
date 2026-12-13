/**
 * Whether editor code has an entrypoint a runner can execute directly.
 * Pure and lang-driven: known compiled langs need an explicit main pattern,
 * python and unknown langs always count as runnable so Run is never hidden
 * for a language this check does not understand.
 */
/** Remove empty Go main stubs (func main with an empty body), which exist
 * only so a package-main lesson compiles under go test; they run nothing. */
export function stripEmptyGoMains(code: string): string {
	return code.replace(/func\s+main\s*\(\s*\)\s*\{\s*\}/g, '');
}

/**
 * Effective entrypoint for demo-main purposes: like hasEntrypoint, except
 * python code counts only with a __main__ guard (or a top-level main()
 * call), and in Go files mode an empty-main stub alone does not count.
 * hasEntrypoint itself
 * is unchanged (other steps rely on its python/unknown-always-true rule).
 */
export function hasEffectiveEntrypoint(lang: string, code: string, opts?: { filesMode?: boolean }): boolean {
	const lower = lang.toLowerCase().trim();
	if (lower.startsWith('python')) {
		return /__name__\s*==\s*['"]__main__['"]/.test(code) || /^\s*main\s*\(\s*\)/m.test(code);
	}
	if (lower.startsWith('go') && opts?.filesMode) {
		// Files-mode Go lessons ship an empty main stub beside the real code
		// (store/handlers), so the stub alone is not a runnable entrypoint
		// there. Legacy single-file Go starters keep the plain hasEntrypoint
		// rule: their empty stub is the shipped entry shape.
		return hasEntrypoint(lang, stripEmptyGoMains(code));
	}
	return hasEntrypoint(lang, code);
}

export function hasEntrypoint(lang: string, code: string): boolean {
	const lower = lang.toLowerCase().trim();
	if (lower.startsWith('rust')) return /\bfn\s+main\s*\(/.test(code);
	if (lower.startsWith('go')) return /^\s*func\s+main\s*\(/m.test(code);
	if (lower.startsWith('dart')) return /\bvoid\s+main\s*\(/.test(code) || /^\s*main\s*\(/m.test(code);
	return true;
}

/**
 * Whether editor code has an entrypoint a runner can execute directly.
 * Pure and lang-driven: known compiled langs need an explicit main pattern,
 * python and unknown langs always count as runnable so Run is never hidden
 * for a language this check does not understand.
 */
export function hasEntrypoint(lang: string, code: string): boolean {
	const lower = lang.toLowerCase().trim();
	if (lower.startsWith('rust')) return /\bfn\s+main\s*\(/.test(code);
	if (lower.startsWith('go')) return /^\s*func\s+main\s*\(/m.test(code);
	if (lower.startsWith('dart')) return /\bvoid\s+main\s*\(/.test(code) || /^\s*main\s*\(/m.test(code);
	return true;
}

/**
 * Pure builders for the code a learner-piece step runs. No runner or DOM
 * knowledge here: substitution and assembly only, so both are unit-tested
 * without a component. Entry filenames are applied server-side per profile.
 */

export type FillBlank = { id: string; choices: string[] };

/**
 * Substitute every {{blankId}} marker in fill code with the chosen choice
 * text. Unanswered, out-of-range, or unknown markers are left unchanged so
 * the entrypoint gate (or a compile error) makes the problem visible.
 * Repeated markers are all replaced.
 */
export function buildFillCode(
	code: string,
	blanks: readonly FillBlank[],
	answers: Readonly<Record<string, number | undefined>>,
): string {
	const byId = new Map(blanks.map((b) => [b.id, b] as const));
	return code.replace(/\{\{([^}]+)\}\}/g, (marker, id: string) => {
		const blank = byId.get(id);
		if (!blank) return marker;
		const picked = answers[id];
		if (picked === undefined) return marker;
		return blank.choices[picked] ?? marker;
	});
}

export type AssemblableLine = { id: string; text: string };

/**
 * Assemble placed lines in current placed order, excluding the given ids
 * (parsons distractors). Unknown placed ids are skipped. An empty placed
 * list yields empty code.
 */
export function buildAssembledCode(
	lines: readonly AssemblableLine[],
	placed: readonly string[],
	excludeIds: readonly string[] = [],
): string {
	const byId = new Map(lines.map((l) => [l.id, l.text] as const));
	const excluded = new Set(excludeIds);
	return placed
		.filter((id) => !excluded.has(id) && byId.has(id))
		.map((id) => byId.get(id) as string)
		.join('\n');
}

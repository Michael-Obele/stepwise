// rustc emits uppercase codes such as E0308; lowercase lookalikes are ignored.
export function extractRustErrorCodes(text: string): string[] {
	const seen = new Set<string>();
	const codes: string[] = [];
	for (const match of text.matchAll(/\bE\d{4}\b/g)) {
		const code = match[0];
		if (!seen.has(code)) {
			seen.add(code);
			codes.push(code);
		}
	}
	return codes;
}

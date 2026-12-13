import { command } from '$app/server';
import * as v from 'valibot';
import { highlightCode as tokenizeCode } from '../content/highlight.server';
import type { HighlightToken } from '../content/types';

// Live-editor highlighting remote (the "Shiki everywhere" typing surfaces).
// Same server tokenizer CodeBlock data uses, so token shape and the
// .sw-token light/dark color variables match static blocks exactly.
// Never throws past the caller: any tokenizer/validation failure is caught
// client-side and the editor renders plain text (see EditorHighlight).

const inputSchema = v.object({
	lang: v.picklist(['go', 'dart', 'rust', 'python']),
	code: v.pipe(v.string(), v.maxLength(16000))
});

export const highlightCode = command(inputSchema, async (data) => {
	try {
		const result = await tokenizeCode(data.code, data.lang);
		const lines: HighlightToken[][] | null = result?.lines ?? null;
		return { lines };
	} catch {
		return { lines: null };
	}
});

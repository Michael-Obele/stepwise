<script lang="ts">
	import type { HighlightedCode } from '#lib/content/types';
	let {
		code,
		lang,
		highlighted = [],
		highlightedCode
	}: { code: string; lang?: string; highlighted?: number[]; highlightedCode?: HighlightedCode } = $props();
	const lines = $derived(code.split('\n'));
	const highlightSet = $derived(new Set(highlighted));
</script>

<div class="w-full min-w-0 max-w-full overflow-x-auto rounded-xl bg-paper dark:bg-surface-panel">
	{#if highlightedCode && highlightedCode.lines.length === lines.length}<pre aria-label={lang ? lang + ' code' : 'code'} class="min-w-max px-0 py-3 font-mono text-sm leading-6 text-neutral-900 dark:text-neutral-100">{#each lines as line, i (i)}{@const lineTokens = highlightedCode.lines[i] ?? []}<span class="flex px-3 {highlightSet.has(i + 1) ? 'bg-amber-300/15 font-semibold ring-1 ring-amber-400 ring-inset' : ''}"><span aria-hidden="true" class="mr-3 w-8 shrink-0 text-right text-neutral-500 dark:text-neutral-400 select-none">{i + 1}</span><span>{#each lineTokens as token, ti (ti)}{#if token.light}<span class="sw-token" style="--sw-light:{token.light}{token.dark ? ';--sw-dark:' + token.dark : ''}">{token.text}</span>{:else}{token.text}{/if}{/each}{#if lineTokens.length === 0}{' '}{/if}</span></span>{/each}</pre>{:else}<pre aria-label={lang ? lang + ' code' : 'code'} class="min-w-max px-0 py-3 font-mono text-sm leading-6 text-neutral-900 dark:text-neutral-100">{#each lines as line, i (i)}<span class="flex px-3 {highlightSet.has(i + 1) ? 'bg-amber-300/15 font-semibold ring-1 ring-amber-400 ring-inset' : ''}"><span aria-hidden="true" class="mr-3 w-8 shrink-0 text-right text-neutral-500 dark:text-neutral-400 select-none">{i + 1}</span><span>{line || ' '}</span></span>{/each}</pre>{/if}
</div>

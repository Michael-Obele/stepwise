<script lang="ts">
	import type { HighlightedCode } from '../../content/types';
	let {
		code,
		lang,
		highlighted = [],
		highlightedCode
	}: { code: string; lang?: string; highlighted?: number[]; highlightedCode?: HighlightedCode } = $props();
	const lines = $derived(code.split('\n'));
	const highlightSet = $derived(new Set(highlighted));
	const useHighlighted = $derived(
		highlightedCode !== undefined && highlightedCode.lines.length === lines.length
	);
</script>

<div class="min-w-0 overflow-x-auto rounded-lg {useHighlighted ? 'bg-paper dark:bg-pine-950' : 'bg-neutral-900'}">
	{#if highlightedCode && highlightedCode.lines.length === lines.length}<pre aria-label={lang ? lang + ' code' : 'code'} class="min-w-max px-0 py-3 font-mono text-sm leading-6 text-neutral-900 dark:text-neutral-100">{#each lines as line, i}{@const lineTokens = highlightedCode.lines[i] ?? []}<span class="flex px-3 {highlightSet.has(i + 1) ? 'bg-amber-300/30 font-semibold ring-1 ring-amber-400 ring-inset' : ''}"><span aria-hidden="true" class="mr-3 w-8 shrink-0 text-right text-neutral-500 dark:text-neutral-400 select-none">{i + 1}</span><span>{#each lineTokens as token}{#if token.light}<span class="sw-token" style="--sw-light:{token.light}{token.dark ? ';--sw-dark:' + token.dark : ''}">{token.text}</span>{:else}{token.text}{/if}{/each}{#if lineTokens.length === 0}{' '}{/if}</span></span>{/each}</pre>{:else}<pre aria-label={lang ? lang + ' code' : 'code'} class="min-w-max px-0 py-3 font-mono text-sm leading-6 text-neutral-100">{#each lines as line, i}<span class="flex px-3 {highlightSet.has(i + 1) ? 'bg-amber-300/30 font-semibold text-white ring-1 ring-amber-400 ring-inset' : 'text-neutral-200'}"><span aria-hidden="true" class="mr-3 w-8 shrink-0 text-right text-neutral-500 dark:text-neutral-400 select-none">{i + 1}</span><span>{line || ' '}</span></span>{/each}</pre>{/if}
</div>

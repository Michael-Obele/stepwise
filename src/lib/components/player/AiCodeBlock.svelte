<script lang="ts">
	import { useHighlightedCode } from '#lib/components/hooks/use-highlighted-code.svelte.js';

	let {
		text,
		lang = undefined,
		label = undefined
	}: { text: string; lang?: string; label?: string } = $props();

	const lines = useHighlightedCode(() => text, () => lang ?? '');
	const newline = '\n';
</script>

<div>
	{#if label}<p class="mb-1 text-xs text-neutral-500 dark:text-neutral-400">{label}</p>{/if}
	<pre class="overflow-x-auto rounded-xl border border-neutral-200 bg-neutral-100 p-3 font-mono text-sm dark:border-pine-800 dark:bg-surface-panel">{#each lines.current as line, i (i)}{@const empty = typeof line === 'string' ? line === '' : line.length === 0}{#if typeof line === 'string'}{#if empty}<span class="inline-block min-h-lh">{newline}</span>{:else}{line}{/if}{:else}{#each line as token, ti (ti)}<span style={token.style} class={token.class}>{token.content}</span>{/each}{/if}{#if !empty && i < lines.current.length - 1}{newline}{/if}{/each}</pre>
</div>

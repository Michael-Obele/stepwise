<script lang="ts">
	import { safeSources } from '../../content/sourceHref';

	let { sources = [] }: { sources?: string[] } = $props();
	const safe = $derived(safeSources(sources));
</script>

{#if safe.length > 0}
	<div class="mb-3 flex flex-wrap items-center gap-1 text-sm">
		<span class="text-neutral-700 dark:text-neutral-300">Docs for this lesson:</span>
		{#each safe as entry}
			<a href={entry.href} title={entry.href} target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center rounded-full border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">{entry.label}</a>
		{/each}
	</div>
{/if}

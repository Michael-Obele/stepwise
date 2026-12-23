<script lang="ts">
	import { safeSources } from '#lib/content/sourceHref';

	let { sources = [] }: { sources?: string[] } = $props();
	const safe = $derived(safeSources(sources));
</script>

{#if safe.length > 0}
	<p class="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-neutral-700 dark:text-neutral-300">
		<span class="font-medium">Docs:</span>
		{#each safe as entry, i (i)}
			<a href={entry.href} title={entry.href} target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center rounded-md text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover-link dark:text-emerald-300 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{entry.label}</a>
		{/each}
	</p>
{/if}

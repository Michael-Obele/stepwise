<script lang="ts">
	let { sources = [] }: { sources?: string[] } = $props();

	function shortSourceLabel(source: string): string {
		try {
			const url = new URL(source);
			const path = url.pathname.replace(/\/$/, '');
			return path.length > 0 ? url.host + path : url.host;
		} catch {
			return source.replace(/^https?:\/\//, '').replace(/\/$/, '');
		}
	}
</script>

{#if sources.length > 0}
	<div class="mb-3 flex flex-wrap items-center gap-1 text-sm">
		<span class="text-neutral-700 dark:text-neutral-300">Docs for this lesson:</span>
		{#each sources as source}
			<a href={source} target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center rounded-full border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">{shortSourceLabel(source)}</a>
		{/each}
	</div>
{/if}

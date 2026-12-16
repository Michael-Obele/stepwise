<script lang="ts">
	import { parseMarkdown, type Block, type Span } from '../../ai/markdown';

	let { text, class: className = '' }: { text: string; class?: string } = $props();

	const blocks = $derived(parseMarkdown(text));
</script>

{#snippet inline(spans: Span[])}
	{#each spans as span}
		{#if span.kind === 'text'}{span.text}{:else if span.kind === 'strong'}<strong>{@render inline(span.spans)}</strong>{:else if span.kind === 'em'}<em>{@render inline(span.spans)}</em>{:else if span.kind === 'code'}<code class="rounded-md bg-neutral-200 px-1 py-0.5 font-mono text-[0.9em] dark:bg-pine-800">{span.text}</code>{:else if span.kind === 'link'}<a href={span.href} target="_blank" rel="noreferrer noopener" class="rounded-md text-emerald-800 underline dark:text-emerald-300 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">{span.text}</a>{/if}
	{/each}
{/snippet}

<div class="space-y-3 {className}">
	{#each blocks as block}
		{#if block.kind === 'paragraph'}
			<p class="leading-relaxed">{@render inline(block.spans)}</p>
		{:else if block.kind === 'heading'}
			{#if block.level === 2}
				<h3 class="text-base font-semibold">{@render inline(block.spans)}</h3>
			{:else if block.level === 3}
				<h4 class="text-sm font-semibold">{@render inline(block.spans)}</h4>
			{:else}
				<h5 class="text-sm font-semibold">{@render inline(block.spans)}</h5>
			{/if}
		{:else if block.kind === 'code'}
			<div>
				{#if block.lang}<p class="mb-1 text-xs text-neutral-500 dark:text-neutral-400">{block.lang}</p>{/if}
				<pre class="overflow-x-auto rounded-xl border border-neutral-200 bg-neutral-100 p-3 font-mono text-sm dark:border-pine-800 dark:bg-surface-panel">{block.text}</pre>
			</div>
		{:else if block.kind === 'list'}
			{#if block.ordered}
				<ol class="list-decimal space-y-1 pl-5">{#each block.items as item}<li>{@render inline(item)}</li>{/each}</ol>
			{:else}
				<ul class="list-disc space-y-1 pl-5">{#each block.items as item}<li>{@render inline(item)}</li>{/each}</ul>
			{/if}
		{:else if block.kind === 'quote'}
			<blockquote class="border-l-2 pl-3">{@render inline(block.spans)}</blockquote>
		{/if}
	{/each}
</div>
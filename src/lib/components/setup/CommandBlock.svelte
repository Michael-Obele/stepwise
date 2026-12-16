<script lang="ts">
	import * as CodeBlock from '#lib/components/ui/code-block/index.js';
	import type { HighlightedLine } from '#lib/components/hooks/highlighter.js';

	let {
		title,
		code,
		lines,
		wrap = false
	}: { title: string; code: string; lines: HighlightedLine[]; wrap?: boolean } = $props();
</script>

<CodeBlock.Root class="mt-3 bg-paper dark:bg-pine-950">
	<CodeBlock.Header>
		<CodeBlock.Title>{title}</CodeBlock.Title>
		<CodeBlock.Actions>
			<CodeBlock.CopyButton
				value={code}
				aria-label={'Copy command for ' + title}
				class="min-h-11 min-w-11"
			/>
		</CodeBlock.Actions>
	</CodeBlock.Header>
	<CodeBlock.Content {wrap}>
		{#each lines as line, index (index)}
			<CodeBlock.Line code={line} />
		{/each}
	</CodeBlock.Content>
</CodeBlock.Root>

<script lang="ts">
	import type { ShowCodeStep } from '../../content/types';
	import CodeBlock from './CodeBlock.svelte';
	import SayText from './SayText.svelte';
	let { step, focusIndex }: { step: ShowCodeStep; focusIndex: number } = $props();
	const lineCount = $derived(step.code.split('\n').length);
	const highlighted = $derived.by(() => {
		const range = step.focus[focusIndex];
		if (!range) return [] as number[];
		// Clamp to the code: shipped content has a few ranges past the last line (checker warns).
		const from = Math.max(1, range.lines[0]);
		const to = Math.min(lineCount, range.lines[1]);
		const out: number[] = [];
		for (let n = from; n <= to; n++) out.push(n);
		return out;
	});
	const current = $derived(step.focus[focusIndex]);
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<CodeBlock code={step.code} lang={step.lang} highlightedCode={step.highlightedCode} {highlighted} />
{#if current}
	<div aria-live="polite" aria-atomic="true" class="mt-3">
		{#if current.goal}<p class="font-medium text-neutral-900 dark:text-neutral-100">{current.goal}</p>{/if}
		<p class="text-sm text-neutral-700 dark:text-neutral-300">{current.note}</p>
	</div>
{/if}
{#if focusIndex < step.focus.length - 1}
	<p class="mt-2 text-xs text-neutral-500 dark:text-neutral-400">Press Next to highlight the next part.</p>
{/if}

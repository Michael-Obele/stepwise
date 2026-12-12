<script lang="ts">
	import type { ShowCodeStep } from '../../content/types';
	import CodeBlock from './CodeBlock.svelte';
	let { step, focusIndex }: { step: ShowCodeStep; focusIndex: number } = $props();
	const highlighted = $derived.by(() => {
		const range = step.focus[focusIndex];
		if (!range) return [] as number[];
		const out: number[] = [];
		for (let n = range.lines[0]; n <= range.lines[1]; n++) out.push(n);
		return out;
	});
	const current = $derived(step.focus[focusIndex]);
</script>

<p class="mb-4 leading-relaxed">{step.say}</p>
<CodeBlock code={step.code} lang={step.lang} {highlighted} />
{#if current}
	<p aria-live="polite" aria-atomic="true" class="mt-3 text-sm text-neutral-700 dark:text-neutral-300">{current.note}</p>
{/if}
{#if focusIndex < step.focus.length - 1}
	<p class="mt-2 text-xs text-neutral-500 dark:text-neutral-400">Press Next to highlight the next part.</p>
{/if}

<script lang="ts">
	import type { OrderStep } from '../../content/types';
	import SayText from './SayText.svelte';
	import ReorderList from './ReorderList.svelte';
	let {
		step,
		placed,
		checked,
		revealed,
		skipped,
		showAnswerAvailable = false,
		examMode = false,
		onPlacedChange,
		onCheck,
		onReveal
	}: {
		step: OrderStep;
		placed: string[];
		checked: boolean;
		revealed: boolean;
		skipped: boolean;
		showAnswerAvailable?: boolean;
		examMode?: boolean;
		onPlacedChange: (placed: string[]) => void;
		onCheck: () => void;
		onReveal: () => void;
	} = $props();
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<p class="mb-3 font-medium">{step.question}</p>
<ReorderList
	items={step.items.map((it) => ({ id: it.id, label: it.text, highlightedCode: it.highlightedCode }))}
	mode="order"
	solutionOrder={step.solutionOrder}
	explanation={step.explanation}
	{placed}
	{checked}
	{revealed}
	{skipped}
	{showAnswerAvailable}
	{examMode}
	{onPlacedChange}
	{onCheck}
	{onReveal}
/>

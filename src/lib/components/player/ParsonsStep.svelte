<script lang="ts">
	import type { ParsonsStep } from '../../content/types';
	import SayText from './SayText.svelte';
	import ReorderList from './ReorderList.svelte';
	let {
		step,
		placed,
		checked,
		revealed,
		skipped,
		examMode = false,
		onPlacedChange,
		onCheck,
		onReveal,
		onSkip
	}: {
		step: ParsonsStep;
		placed: string[];
		checked: boolean;
		revealed: boolean;
		skipped: boolean;
		examMode?: boolean;
		onPlacedChange: (placed: string[]) => void;
		onCheck: () => void;
		onReveal: () => void;
		onSkip: () => void;
	} = $props();
	const distractorWhy = $derived(Object.fromEntries((step.distractors ?? []).map((d) => [d.id, d.why])));
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<p class="mb-3 font-medium">Task: {step.task}</p>
<ReorderList
	items={step.lines.map((l) => ({ id: l.id, label: l.code }))}
	mode="parsons"
	lang={step.lang}
	solutionOrder={step.solutionOrder}
	acceptOrders={step.acceptOrders ?? []}
	{distractorWhy}
	explanation={step.explanation}
	expectedOutput={step.expectedOutput}
	{placed}
	{checked}
	{revealed}
	{skipped}
	{examMode}
	{onPlacedChange}
	{onCheck}
	{onReveal}
	{onSkip}
/>

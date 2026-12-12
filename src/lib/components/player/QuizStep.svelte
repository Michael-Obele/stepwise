<script lang="ts">
	import type { QuizStep } from '../../content/types';
	import SayText from './SayText.svelte';
	import ChoiceList from './ChoiceList.svelte';
	import { choiceFeedback } from './feedback';
	let {
		step,
		picked,
		name,
		onPick,
		examMode = false
	}: { step: QuizStep; picked: number | undefined; name: string; onPick: (index: number) => void; examMode?: boolean } = $props();
	const feedback = $derived(examMode ? '' : choiceFeedback(step, picked));
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<p class="mb-3 font-medium">{step.question}</p>
<ChoiceList choices={step.choices} selected={picked} {name} legend={step.question} {feedback} onSelect={onPick} />

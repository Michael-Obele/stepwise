<script lang="ts">
	import type { QuizStep } from '../../content/types';
	import ChoiceList from './ChoiceList.svelte';
	import { choiceFeedback } from './feedback';
	let {
		step,
		picked,
		name,
		onPick
	}: { step: QuizStep; picked: number | undefined; name: string; onPick: (index: number) => void } = $props();
	const feedback = $derived(choiceFeedback(step, picked));
</script>

<p class="mb-4 leading-relaxed">{step.say}</p>
<p class="mb-3 font-medium">{step.question}</p>
<ChoiceList choices={step.choices} selected={picked} {name} legend={step.question} {feedback} onSelect={onPick} />

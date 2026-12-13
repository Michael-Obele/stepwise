<script lang="ts">
	import type { QuizStep } from '../../content/types';
	import SayText from './SayText.svelte';
	import ChoiceList from './ChoiceList.svelte';
	import { choiceFeedback, revealedChoiceFeedback } from './feedback';
	import ShowAnswerGate from './ShowAnswerGate.svelte';
	import DocsLine from './DocsLine.svelte';
	let {
		step,
		picked,
		name,
		sources = [],
		onPick,
		examMode = false,
		skipped = false,
		showAnswerAvailable = false,
		onShowAnswer = () => {}
	}: { step: QuizStep; picked: number | undefined; name: string; sources?: string[]; onPick: (index: number) => void; examMode?: boolean; skipped?: boolean; showAnswerAvailable?: boolean; onShowAnswer?: () => void } = $props();
	const feedback = $derived(examMode ? '' : skipped ? revealedChoiceFeedback(step) : choiceFeedback(step, picked));
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<p class="mb-3 font-medium">{step.question}</p>
<DocsLine {sources} />
<ChoiceList choices={step.choices} selected={picked} {name} legend={step.question} {feedback} onSelect={onPick} correctIndex={step.answerIndex} revealed={skipped && !examMode} />
<ShowAnswerGate visible={showAnswerAvailable && !examMode && !skipped} {onShowAnswer} />

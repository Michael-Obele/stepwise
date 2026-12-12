<script lang="ts">
	import type { TraceStep } from '../../content/types';
	import SayText from './SayText.svelte';
	import CodeBlock from './CodeBlock.svelte';
	import ChoiceList from './ChoiceList.svelte';
	import { choiceFeedback } from './feedback';
	let {
		step,
		picked,
		name,
		stage,
		onPick,
		examMode = false
	}: {
		step: TraceStep;
		examMode?: boolean;
		picked: number | undefined;
		name: string;
		stage: number;
		onPick: (index: number) => void;
	} = $props();

	const frame = $derived(step.frames[Math.min(stage, step.frames.length - 1)]);
	const isQuestionFrame = $derived(stage === step.questionFrame);
	// The asked value stays hidden at the question frame until the learner commits a choice.
	const hideAsked = $derived(isQuestionFrame && (picked === undefined || examMode));
	const summary = $derived.by(() => {
		if (!frame) return '';
		const parts = frame.vars.map((v) => {
			if (hideAsked && v.name === step.questionVar) return v.name + ': predict this value';
			return v.name + ' is ' + v.value;
		});
		return 'After line ' + frame.afterLine + ': ' + parts.join(', ') + '.';
	});
	const feedback = $derived(examMode ? '' : choiceFeedback(step, picked));
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
{#if frame}
	<div class="mb-4"><CodeBlock code={step.code} lang={step.lang} highlightedCode={step.highlightedCode} highlighted={[frame.afterLine]} /></div>

	<div class="mb-4 overflow-x-auto">
		<table class="w-full border-collapse text-sm">
			<caption class="pb-2 text-left font-medium">
				Variable values after line {frame.afterLine} (frame {stage + 1} of {step.frames.length})
			</caption>
			<thead>
				<tr>
					<th scope="col" class="border border-neutral-300 dark:border-pine-800 px-3 py-2 text-left">Variable</th>
					<th scope="col" class="border border-neutral-300 dark:border-pine-800 px-3 py-2 text-left">Value</th>
				</tr>
			</thead>
			<tbody>
				{#each frame.vars as v}
					<tr class={isQuestionFrame && v.name === step.questionVar ? 'font-semibold' : ''}>
						<th scope="row" class="border border-neutral-300 dark:border-pine-800 px-3 py-2 text-left font-mono">
							{v.name}{#if isQuestionFrame && v.name === step.questionVar}
								<span class="ml-2 rounded bg-amber-200 dark:bg-amber-900 px-2 py-0.5 text-xs font-semibold text-amber-950 dark:text-amber-100">predict this one</span>
							{/if}
						</th>
						<td class="border border-neutral-300 dark:border-pine-800 px-3 py-2 font-mono">
							{#if hideAsked && v.name === step.questionVar}?{:else}{v.value}{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	{#if frame.note}<p class="mb-3 text-sm text-neutral-700 dark:text-neutral-300">{frame.note}</p>{/if}

	<div aria-live="polite" aria-atomic="true" class="min-h-6">
		<p class="sr-only">{summary}</p>
	</div>

	{#if isQuestionFrame}
		<p class="mb-3 font-medium">{step.question}</p>
		<ChoiceList choices={step.choices} selected={picked} {name} legend={step.question} {feedback} onSelect={onPick} />
		{#if picked === undefined}<p class="mt-2 text-xs text-neutral-600 dark:text-neutral-400">Pick an answer to unlock Next.</p>{/if}
	{:else if stage < step.questionFrame}
		<p class="text-xs text-neutral-500 dark:text-neutral-400">Press Next to step through the frames. The prediction question comes at frame {step.questionFrame + 1}.</p>
	{:else}
		<p class="text-xs text-neutral-500 dark:text-neutral-400">Press Back to return to the prediction question at frame {step.questionFrame + 1}.</p>
	{/if}
{/if}

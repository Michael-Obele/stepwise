<script lang="ts">
	import type { FillStep } from '../../content/types';
	import SayText from './SayText.svelte';
	let {
		step,
		answers,
		checked,
		skipped,
		examMode = false,
		onAnswer,
		onCheck,
		onSkip
	}: {
		step: FillStep;
		examMode?: boolean;
		answers: Record<string, number>;
		checked: boolean;
		skipped: boolean;
		onAnswer: (blankId: string, choiceIndex: number) => void;
		onCheck: () => void;
		onSkip: () => void;
	} = $props();

	const parts = $derived(step.code.split(/(\{\{[^}]+\}\})/g));
	const allAnswered = $derived(step.blanks.every((b) => answers[b.id] !== undefined));
	const allCorrect = $derived(step.blanks.every((b) => answers[b.id] === b.answerIndex));
	const checkedBoxClass = $derived(
		allCorrect
			? 'space-y-1 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'
			: 'space-y-1 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-950 dark:border-red-800 dark:bg-red-950 dark:text-red-100'
	);

	function blankIdFor(part: string): string | null {
		if (!part.startsWith('{{') || !part.endsWith('}}')) return null;
		return part.slice(2, -2);
	}
	function blankFor(blankId: string) {
		return step.blanks.find((b) => b.id === blankId);
	}
	function selectWidth(blankId: string): number {
		const blank = blankFor(blankId);
		if (!blank) return 12;
		const longest = Math.max(...blank.choices.map((c) => c.length), 6);
		return longest + 4;
	}
	function handleSelect(blankId: string, event: Event) {
		const target = event.currentTarget as HTMLSelectElement;
		if (target.value !== '') onAnswer(blankId, Number(target.value));
	}
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />

<div class="min-w-0 overflow-x-auto rounded-lg bg-neutral-900 p-4 text-neutral-100">
	<div class="min-w-max font-mono text-sm leading-7 whitespace-pre">
		{#each parts as part, pi}
			{@const blankId = blankIdFor(part)}
			{#if blankId !== null && blankFor(blankId)}
				{@const blank = blankFor(blankId)}
				<label class="sr-only" for="fill-{blankId}">Choose blank {blankId}</label>
				<select
					id="fill-{blankId}"
					value={answers[blankId] ?? ''}
					onchange={(e) => blank && handleSelect(blankId, e)}
					style="width: {blank ? selectWidth(blankId) : 12}ch"
					class="mx-1 inline-block min-h-11 max-w-none rounded border border-neutral-400 dark:border-neutral-600 bg-white dark:bg-pine-800 px-1 py-0.5 align-baseline font-mono text-sm text-neutral-900 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 focus-visible:outline-none"
				>
					<option value="" disabled>choose</option>
					{#if blank}
						{#each blank.choices as choice, ci}<option value={ci}>{choice}</option>{/each}
					{/if}
				</select>
			{:else}<span>{part}</span>{/if}
		{/each}
	</div>
</div>

<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
	{#if checked && !examMode}
		<ul class={checkedBoxClass}>
			{#each step.blanks as blank, bi}
				{#if answers[blank.id] === blank.answerIndex}
					<li><span class="font-semibold text-emerald-600 dark:text-emerald-400" aria-hidden="true">✓</span> Blank {bi + 1}: correct.</li>
				{:else}
					<li><span class="font-semibold text-red-500 dark:text-red-400" aria-hidden="true">!</span> Blank {bi + 1}: not yet. <SayText text={blank.why} allowLinks /></li>
				{/if}
			{/each}
			{#if step.blanks.every((b) => answers[b.id] === b.answerIndex)}
				<li class="font-medium">All blanks correct. Expected output: {step.expectedOutput}</li>
			{/if}
		</ul>
	{:else if skipped && !examMode}
		<div class="rounded-lg bg-neutral-100 dark:bg-pine-800 p-3 text-sm text-neutral-800 dark:text-neutral-200">
			<p>Task skipped. Correct answers:</p>
			<ul class="mt-1 list-disc space-y-1 pl-5">
				{#each step.blanks as blank, bi}<li>Blank {bi + 1}: {blank.choices[blank.answerIndex]}</li>{/each}
			</ul>
			<p class="mt-1">Expected output was: {step.expectedOutput}</p>
		</div>
	{/if}
</div>

<div class="mt-4 flex flex-wrap gap-2">
	<button
		type="button"
		disabled={!allAnswered}
		aria-describedby={!allAnswered ? 'fill-check-hint' : undefined}
		onclick={onCheck}
		class="rounded-lg bg-emerald-700 px-4 py-2 min-h-11 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
	>Check</button>
	{#if !allAnswered}<p id="fill-check-hint" class="self-center text-xs text-neutral-600 dark:text-neutral-400">Pick an answer for every blank first.</p>{/if}
	{#if !skipped && !examMode}
		<button
			type="button"
			onclick={onSkip}
			class="rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 min-h-11 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
		>Skip task</button>
	{/if}
</div>

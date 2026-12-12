<script lang="ts">
	import type { MatchStep } from '../../content/types';
	import SayText from './SayText.svelte';
	let {
		step,
		selections,
		checked,
		revealed,
		skipped,
		examMode = false,
		onSelect,
		onSelectionsChange,
		onCheck,
		onReveal,
		onSkip
	}: {
		step: MatchStep;
		examMode?: boolean;
		selections: Record<string, string>;
		checked: boolean;
		revealed: boolean;
		skipped: boolean;
		onSelect: (pairId: string, right: string) => void;
		onSelectionsChange: (selections: Record<string, string>) => void;
		onCheck: () => void;
		onReveal: () => void;
		onSkip: () => void;
	} = $props();

	const allChosen = $derived(step.pairs.every((pr) => selections[pr.id] !== undefined && selections[pr.id] !== ''));
	const correctCount = $derived(step.pairs.filter((pr) => selections[pr.id] === pr.right).length);
	const allCorrect = $derived(correctCount === step.pairs.length);
	const locked = $derived(revealed || skipped);
	const doneCorrect = $derived(!examMode && checked && allCorrect);
	const verdict = $derived(
		revealed
			? 'Revealed. ' + correctCount + ' of ' + step.pairs.length + ' pairs correct.'
			: skipped
				? 'Task skipped.'
				: checked
					? correctCount + ' of ' + step.pairs.length + ' pairs correct.'
					: ''
	);

	function handleSelect(pairId: string, event: Event) {
		const value = (event.currentTarget as HTMLSelectElement).value;
		if (value !== '') onSelect(pairId, value);
	}
	function reveal() {
		onSelectionsChange(Object.fromEntries(step.pairs.map((pr) => [pr.id, pr.right])));
		onReveal();
	}
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<p class="mb-3 font-medium">{step.question}</p>

<div class="space-y-3">
	{#each step.pairs as pair}
		<div class="flex flex-wrap items-center gap-3">
			<label class="min-w-40 flex-1 font-medium" for={'match-' + pair.id}>{pair.left}</label>
			<select
				id={'match-' + pair.id}
				value={selections[pair.id] ?? ''}
				disabled={locked}
				onchange={(e) => handleSelect(pair.id, e)}
				class="min-h-11 min-w-52 flex-1 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-pine-800 px-3 py-2 text-neutral-900 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
			>
				<option value="" disabled>choose</option>
				{#each step.options as option}<option value={option}>{option}</option>{/each}
			</select>
		</div>
	{/each}
</div>

<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
	{#if verdict && !examMode}<p class="mb-2 text-sm font-medium">{verdict}</p>{/if}
	{#if !examMode && (checked || revealed)}
		<ul class="space-y-1 rounded-lg bg-neutral-100 dark:bg-pine-800 p-3 text-sm text-neutral-800 dark:text-neutral-200">
			{#each step.pairs as pair, pi}
				{#if selections[pair.id] === pair.right}
					<li>✓ Pair {pi + 1} ({pair.left}): correct.{pair.why ? ' ' + pair.why : ''}</li>
				{:else}
					<li>! Pair {pi + 1} ({pair.left}): not yet.{pair.why ? ' ' + pair.why : ''}</li>
				{/if}
			{/each}
			{#if allCorrect || revealed}
				<li class="font-medium">{step.explanation}</li>
			{/if}
		</ul>
	{:else if skipped && !examMode}
		<p class="rounded-lg bg-neutral-100 dark:bg-pine-800 p-3 text-sm text-neutral-800 dark:text-neutral-200">Task skipped. {step.explanation}</p>
	{/if}
</div>

<div class="mt-4 flex flex-wrap gap-2">
	{#if !locked && !doneCorrect}
		<button
			type="button"
			data-primary-action="check"
			disabled={!allChosen}
			onclick={onCheck}
			class="rounded-lg bg-emerald-700 px-4 py-2 min-h-11 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
		>Check</button>
		{#if !examMode}
		<button
			type="button"
			onclick={reveal}
			class="rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 min-h-11 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
		>Reveal</button>
		<button
			type="button"
			onclick={onSkip}
			class="rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 min-h-11 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
		>Skip task</button>
		{/if}
	{/if}
</div>

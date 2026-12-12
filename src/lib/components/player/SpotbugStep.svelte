<script lang="ts">
	import type { SpotbugStep } from '../../content/types';
	import SayText from './SayText.svelte';
	let {
		step,
		pickedLine,
		checked,
		revealed,
		skipped,
		examMode = false,
		onPick,
		onCheck,
		onReveal,
		onSkip
	}: {
		step: SpotbugStep;
		examMode?: boolean;
		pickedLine: number | undefined;
		checked: boolean;
		revealed: boolean;
		skipped: boolean;
		onPick: (line: number) => void;
		onCheck: () => void;
		onReveal: () => void;
		onSkip: () => void;
	} = $props();

	const lines = $derived(step.code.split('\n'));
	const correct = $derived(pickedLine === step.bugLine);
	const doneCorrect = $derived(!examMode && checked && correct);
	const locked = $derived(revealed || skipped);
	const showBugMark = $derived(!examMode && (revealed || skipped));
	const wrongLine = $derived(checked && !correct && pickedLine !== undefined);
	const verdict = $derived(
		revealed
			? 'Revealed. The bug is on line ' + step.bugLine + '.'
			: skipped
				? 'Task skipped. The bug is on line ' + step.bugLine + '.'
				: doneCorrect
					? 'Correct. Line ' + step.bugLine + ' is the bug.'
					: wrongLine
						? step.hint
							? 'Not that line. ' + step.hint
							: 'Not that line. Read it again from the top.'
						: ''
	);
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<p class="mb-3 font-medium">{step.question}</p>

<div role="radiogroup" aria-label={step.question} class="flex flex-col gap-2">
	{#each lines as line, li}
		{@const lineNo = li + 1}
		<label
			aria-label={'Line ' + lineNo + ': ' + line}
			class="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 font-mono text-sm focus-within:ring-2 focus-within:ring-emerald-700 focus-within:ring-offset-2 focus-within:outline-none {pickedLine === lineNo
				? 'border-emerald-700 bg-emerald-50 font-semibold ring-2 ring-emerald-700 dark:bg-emerald-950'
				: 'border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 hover:border-neutral-400 dark:hover:border-neutral-500'}"
		>
			<input
				type="radio"
				name="spotbug-line"
				value={lineNo}
				checked={pickedLine === lineNo}
				disabled={locked}
				onchange={() => onPick(lineNo)}
				class="sr-only"
			/>
			<span aria-hidden="true" class="w-8 shrink-0 text-right text-neutral-500 dark:text-neutral-400 select-none">{lineNo}</span>
			<span class="min-w-0 whitespace-pre-wrap break-all">{line || ' '}</span>
			{#if showBugMark && lineNo === step.bugLine}
				<span class="ml-auto shrink-0 rounded bg-amber-200 dark:bg-amber-900 px-2 py-0.5 text-xs font-semibold text-amber-950 dark:text-amber-100">bug</span>
			{/if}
		</label>
	{/each}
</div>

<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
	{#if verdict && !examMode}<p class="rounded-lg bg-neutral-100 dark:bg-pine-800 p-3 text-sm text-neutral-800 dark:text-neutral-200">{verdict}</p>{/if}
	{#if !examMode && (doneCorrect || revealed || skipped)}
		<p class="mt-2 rounded-lg bg-neutral-100 dark:bg-pine-800 p-3 text-sm font-medium text-neutral-800 dark:text-neutral-200">{step.explanation}</p>
	{/if}
</div>

<div class="mt-4 flex flex-wrap gap-2">
	{#if !locked && !doneCorrect}
		<button
			type="button"
			data-primary-action="check"
			disabled={pickedLine === undefined}
			onclick={onCheck}
			class="rounded-lg bg-emerald-700 px-4 py-2 min-h-11 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
		>Check</button>
		{#if !examMode}
		<button
			type="button"
			onclick={onReveal}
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

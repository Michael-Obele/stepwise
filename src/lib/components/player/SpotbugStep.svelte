<script lang="ts">
	import type { SpotbugStep } from '#lib/content/types';
import { Button } from '#lib/components/ui/button/index.js';
	import SayText from './SayText.svelte';
	import ShowAnswerGate from './ShowAnswerGate.svelte';
	let {
		step,
		pickedLine,
		checked,
		revealed,
		skipped,
		showAnswerAvailable = false,
		examMode = false,
		onPick,
		onCheck,
		onReveal
	}: {
		step: SpotbugStep;
		examMode?: boolean;
		pickedLine: number | undefined;
		checked: boolean;
		revealed: boolean;
		skipped: boolean;
		showAnswerAvailable?: boolean;
		onPick: (line: number) => void;
		onCheck: () => void;
		onReveal: () => void;
	} = $props();

	const lines = $derived(step.code.split('\n'));
	const highlightedLines = $derived.by(() => {
		const hc = step.highlightedCode;
		if (!hc || hc.lines.length !== lines.length) return null;
		for (let i = 0; i < lines.length; i++) {
			if ((hc.lines[i] ?? []).map((t) => t.text).join('') !== lines[i]) return null;
		}
		return hc.lines;
	});
	const correct = $derived(pickedLine === step.bugLine);
	const doneCorrect = $derived(!examMode && checked && correct);
	const locked = $derived(revealed || skipped);
	const showBugMark = $derived(!examMode && (revealed || skipped));
	const wrongLine = $derived(checked && !correct && pickedLine !== undefined);
	const verdictBoxClass = $derived(
		doneCorrect
			? 'rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'
			: wrongLine
				? 'rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-950 dark:border-red-800 dark:bg-red-950 dark:text-red-100'
				: 'rounded-xl bg-neutral-100 p-3 text-sm text-neutral-800 dark:bg-pine-800 dark:text-neutral-200'
	);
	const explanationBoxClass = $derived(
		doneCorrect
			? 'rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'
			: 'rounded-xl bg-neutral-100 p-3 text-sm font-medium text-neutral-800 dark:bg-pine-800 dark:text-neutral-200'
	);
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
			class="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 font-mono text-sm focus-within:ring-2 focus-within:ring-emerald-700 focus-within:ring-offset-2 focus-within:outline-none {pickedLine === lineNo
				? 'border-emerald-700 bg-emerald-50 font-semibold ring-2 ring-emerald-700 dark:bg-emerald-950'
				: 'border-neutral-300 dark:border-input bg-white dark:bg-pine-800 dark:text-neutral-100 hover:border-neutral-400 dark:hover:border-neutral-500'}"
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
			<span class="min-w-0 whitespace-pre-wrap break-all">{#if highlightedLines}{#each highlightedLines[li] ?? [] as token}{#if token.light}<span class="sw-token" style="--sw-light:{token.light}{token.dark ? ';--sw-dark:' + token.dark : ''}">{token.text}</span>{:else}{token.text}{/if}{/each}{#if (highlightedLines[li] ?? []).length === 0}{' '}{/if}{:else}{line || ' '}{/if}</span>
			{#if showBugMark && lineNo === step.bugLine}
				<span class="ml-auto shrink-0 rounded-md bg-amber-200 dark:bg-amber-900 px-2 py-0.5 text-xs font-semibold text-amber-950 dark:text-amber-100">bug</span>
			{/if}
		</label>
	{/each}
</div>

<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
	{#if verdict && !examMode}<div class={verdictBoxClass}>{verdict}</div>{/if}
	{#if !examMode && (doneCorrect || revealed || skipped)}
		<div class="mt-2 {explanationBoxClass}"><SayText text={step.explanation} allowLinks /></div>
	{/if}
</div>

<div class="mt-4 flex flex-wrap gap-2">
	{#if !locked && !doneCorrect}
		<Button variant="default"
			type="button"
			data-primary-action="check"
			disabled={pickedLine === undefined}
			aria-describedby={pickedLine === undefined ? 'spotbug-check-hint' : undefined}
			onclick={onCheck}
			class="rounded-md bg-emerald-700 px-4 py-2 min-h-11 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 hover:bg-emerald-700"
		>Check</Button>
		{#if pickedLine === undefined}<p id="spotbug-check-hint" class="self-center text-xs text-neutral-600 dark:text-neutral-400">Pick a line first.</p>{/if}
	{/if}
</div>

<ShowAnswerGate visible={showAnswerAvailable && !examMode && !locked && !doneCorrect} onShowAnswer={onReveal} />

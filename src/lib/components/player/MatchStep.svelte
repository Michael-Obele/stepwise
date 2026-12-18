<script lang="ts">
	import type { MatchStep } from '#lib/content/types';
import { Button } from '#lib/components/ui/button/index.js';
import { Label } from '#lib/components/ui/label/index.js';
import * as Select from '#lib/components/ui/select/index.js';
	import SayText from './SayText.svelte';
	import ShowAnswerGate from './ShowAnswerGate.svelte';
	let {
		step,
		selections,
		checked,
		revealed,
		skipped,
		showAnswerAvailable = false,
		examMode = false,
		onSelect,
		onSelectionsChange,
		onCheck,
		onReveal
	}: {
		step: MatchStep;
		examMode?: boolean;
		selections: Record<string, string>;
		checked: boolean;
		revealed: boolean;
		skipped: boolean;
		showAnswerAvailable?: boolean;
		onSelect: (pairId: string, right: string) => void;
		onSelectionsChange: (selections: Record<string, string>) => void;
		onCheck: () => void;
		onReveal: () => void;
	} = $props();

	const allChosen = $derived(step.pairs.every((pr) => selections[pr.id] !== undefined && selections[pr.id] !== ''));
	const correctCount = $derived(step.pairs.filter((pr) => selections[pr.id] === pr.right).length);
	const unansweredCount = $derived(step.pairs.filter((pr) => selections[pr.id] === undefined || selections[pr.id] === '').length);
	const allCorrect = $derived(correctCount === step.pairs.length);
	const locked = $derived(revealed || skipped);
	const checkedBoxClass = $derived(
		revealed
			? 'space-y-1 rounded-xl bg-neutral-100 p-3 text-sm text-neutral-800 dark:bg-pine-800 dark:text-neutral-200'
			: allCorrect
				? 'space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'
				: 'space-y-1 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-950 dark:border-red-800 dark:bg-red-950 dark:text-red-100'
	);
	const doneCorrect = $derived(!examMode && checked && allCorrect);
	const verdict = $derived(
		revealed
			? 'Revealed. ' + correctCount + ' of ' + step.pairs.length + ' pairs correct.'
			: skipped
				? 'Task skipped.'
				: checked
					? correctCount + ' of ' + step.pairs.length + ' pairs correct.' + (unansweredCount > 0 ? ' ' + unansweredCount + ' unanswered.' : '')
					: ''
	);

	function leftTokens(pair: MatchStep['pairs'][number]) {
		const hc = pair.highlightedLeft;
		if (!hc || hc.lines.length !== 1) return null;
		const tokens = hc.lines[0] ?? [];
		return tokens.map((t) => t.text).join('') === pair.left ? tokens : null;
	}
	function handleSelect(pairId: string, value: string) {
		if (value !== '') onSelect(pairId, value);
	}	function reveal() {
		onSelectionsChange(Object.fromEntries(step.pairs.map((pr) => [pr.id, pr.right])));
		onReveal();
	}
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<p class="mb-3 font-medium">{step.question}</p>

<div class="space-y-3">
	{#each step.pairs as pair}
		{@const leftToks = leftTokens(pair)}
		<div class="flex flex-wrap items-center gap-3">
			<Label class="min-w-40 flex-1 font-medium text-base leading-normal" for={'match-' + pair.id}>{#if leftToks}{#each leftToks as token}{#if token.light}<span class="sw-token" style="--sw-light:{token.light}{token.dark ? ';--sw-dark:' + token.dark : ''}">{token.text}</span>{:else}{token.text}{/if}{/each}{#if leftToks.length === 0}{' '}{/if}{:else}{pair.left}{/if}</Label>
			<Select.Root
			type="single"
			value={selections[pair.id] ?? ''}
			disabled={locked}
			onValueChange={(v) => handleSelect(pair.id, v)}
			items={step.options.map((option) => ({ value: option, label: option }))}
		>
			<Select.Trigger
				id={'match-' + pair.id}
				class="min-h-11 min-w-52 flex-1 rounded-md border border-neutral-300 dark:border-input bg-white dark:bg-pine-800 px-3 py-2 text-neutral-900 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
			>
				<Select.Value placeholder="choose" />
			</Select.Trigger>
			<Select.Content>
				{#each step.options as option}<Select.Item value={option} label={option}>{option}</Select.Item>{/each}
			</Select.Content>
		</Select.Root>
		</div>
	{/each}
</div>

<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
	{#if verdict && !examMode}<p class="mb-2 text-sm font-medium">{verdict}</p>{/if}
	{#if !examMode && (checked || revealed)}
		<ul class={checkedBoxClass}>
			{#each step.pairs as pair, pi}
				{#if selections[pair.id] === pair.right}
					<li><span class="font-semibold text-emerald-600 dark:text-emerald-400" aria-hidden="true">✓</span> Pair {pi + 1} ({pair.left}): correct.{#if pair.why} <SayText text={pair.why} allowLinks />{/if}</li>
				{:else if selections[pair.id] === undefined || selections[pair.id] === ''}
					<li><span class="font-semibold text-red-500 dark:text-red-400" aria-hidden="true">!</span> Pair {pi + 1} ({pair.left}): not answered yet. Choose a match for this item.{#if pair.why} <SayText text={pair.why} allowLinks />{/if}</li>
				{:else}
					<li><span class="font-semibold text-red-500 dark:text-red-400" aria-hidden="true">!</span> Pair {pi + 1} ({pair.left}): not yet.{#if pair.why} <SayText text={pair.why} allowLinks />{/if}</li>
				{/if}
			{/each}
			{#if allCorrect || revealed}
				<li class="font-medium"><SayText text={step.explanation} allowLinks /></li>
			{/if}
		</ul>
	{:else if skipped && !examMode}
		<div class="rounded-xl bg-neutral-100 p-3 text-sm text-neutral-800 dark:bg-pine-800 dark:text-neutral-200">Task skipped. <SayText text={step.explanation} allowLinks /></div>
	{/if}
</div>

<div class="mt-4 flex flex-wrap gap-2">
	{#if !locked && !doneCorrect}
		<Button variant="default"
			type="button"
			data-primary-action="check"
			disabled={!allChosen}
			aria-describedby={!allChosen ? 'match-check-hint' : undefined}
			onclick={onCheck}
			class="rounded-md bg-emerald-700 px-4 py-2 min-h-11 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 hover:bg-emerald-700"
		>Check</Button>
		{#if !allChosen}<p id="match-check-hint" class="self-center text-xs text-neutral-600 dark:text-neutral-400">Choose a pair for every item first.</p>{/if}
	{/if}
</div>

<ShowAnswerGate visible={showAnswerAvailable && !examMode && !locked && !doneCorrect} onShowAnswer={reveal} />

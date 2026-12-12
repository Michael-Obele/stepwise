<script lang="ts">
	import type { RecallStep } from '../../content/types';
	import SayText from './SayText.svelte';
	import { normalizeRecallAnswer } from './feedback';
	let {
		step,
		choiceAnswers,
		textAnswers,
		checked,
		revealed,
		skipped,
		examMode = false,
		submitted = false,
		closing = false,
		nextConcept = null,
		finished = false,
		probe = false,
		sources = [],
		onChoice,
		onText,
		onCheck,
		onReveal,
		onSkip,
		onFinish
	}: {
		step: RecallStep;
		choiceAnswers: Record<string, number>;
		textAnswers: Record<string, string>;
		checked: boolean;
		revealed: boolean;
		skipped: boolean;
		examMode?: boolean;
		submitted?: boolean;
		closing?: boolean;
		nextConcept?: { slug: string; title: string; href: string } | null;
		finished?: boolean;
		probe?: boolean;
		sources?: string[];
		onChoice: (blankId: string, choiceIndex: number) => void;
		onText: (blankId: string, text: string) => void;
		onCheck: () => void;
		onReveal: () => void;
		onSkip: () => void;
		onFinish?: () => void;
	} = $props();

	const parts = $derived(step.template.split(/(\{\{[^}]+\}\})/g));
	function blankIdFor(part: string): string | null {
		if (!part.startsWith('{{') || !part.endsWith('}}')) return null;
		return part.slice(2, -2);
	}
	function blankIndex(id: string): number {
		return step.blanks.findIndex((b) => b.id === id) + 1;
	}
	function isBlankCorrect(id: string): boolean {
		if (step.mode === 'choice') {
			const blank = step.blanks.find((b) => b.id === id);
			return !!blank && choiceAnswers[id] === blank.answerIndex;
		}
		const blank = step.blanks.find((b) => b.id === id);
		if (!blank || step.mode !== 'text') return false;
		const norm = normalizeRecallAnswer(textAnswers[id] ?? '', step.normalize);
		return norm !== '' && blank.accepted.some((a) => normalizeRecallAnswer(a, step.normalize) === norm);
	}
	const allCorrect = $derived(step.blanks.every((b) => isBlankCorrect(b.id)));
	const checkedBoxClass = $derived(
		revealed
			? 'space-y-1 rounded-lg bg-neutral-100 p-3 text-sm text-neutral-800 dark:bg-pine-800 dark:text-neutral-200'
			: allCorrect
				? 'space-y-1 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'
				: 'space-y-1 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-950 dark:border-red-800 dark:bg-red-950 dark:text-red-100'
	);
	const allAnswered = $derived(
		step.mode === 'choice'
			? step.blanks.every((b) => choiceAnswers[b.id] !== undefined)
			: step.blanks.every((b) => (textAnswers[b.id] ?? '').trim() !== '')
	);
	const done = $derived(revealed || skipped || (checked && allCorrect && !examMode) || (closing && examMode && checked));
	const locked = $derived(revealed || skipped);
	function selectWidth(id: string): number {
		if (step.mode !== 'choice') return 16;
		const blank = step.blanks.find((b) => b.id === id);
		if (!blank || step.mode !== 'choice') return 12;
		return Math.max(...blank.choices.map((c) => c.length), 6) + 4;
	}
	function handleSelect(blankId: string, event: Event) {
		const target = event.currentTarget as HTMLSelectElement;
		if (target.value !== '') onChoice(blankId, Number(target.value));
	}
	function handleText(blankId: string, event: Event) {
		onText(blankId, (event.currentTarget as HTMLInputElement).value);
	}
	function reveal() {
		if (step.mode === 'choice') {
			for (const b of step.blanks) onChoice(b.id, b.answerIndex);
		} else {
			for (const b of step.blanks) onText(b.id, b.model);
		}
		onReveal();
	}
	function revealedChoiceAnswer(id: string): string {
		const blank = step.blanks.find((b) => b.id === id);
		return blank && 'choices' in blank ? blank.choices[blank.answerIndex] : '';
	}
	function revealedTextAnswer(id: string): string {
		const blank = step.blanks.find((b) => b.id === id);
		return blank && 'model' in blank ? blank.model : '';
	}
	function blankWhyText(id: string): string {
		const blank = step.blanks.find((b) => b.id === id);
		return blank && 'why' in blank ? blank.why : '';
	}
	function submitCheck(event: Event) {
		event.preventDefault();
		if (allAnswered && !locked) onCheck();
	}
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />

<form onsubmit={submitCheck}>
	<p class="leading-loose">
		{#each parts as part, pi}
			{@const blankId = blankIdFor(part)}
			{#if blankId !== null && step.blanks.some((b) => b.id === blankId)}
				{#if step.mode === 'choice'}
					{@const blank = step.blanks.find((b) => b.id === blankId)}
					<label class="sr-only" for={'recall-choice-' + blankId}>Blank {blankIndex(blankId)}</label>
					<select
						id={'recall-choice-' + blankId}
						value={choiceAnswers[blankId] ?? ''}
						disabled={locked}
						onchange={(e) => handleSelect(blankId, e)}
						style="width: {selectWidth(blankId)}ch"
						class="mx-1 inline-block min-h-11 max-w-none rounded border border-neutral-400 dark:border-neutral-600 bg-white dark:bg-pine-800 px-1 py-0.5 align-baseline text-sm text-neutral-900 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 focus-visible:outline-none"
					>
						<option value="" disabled>choose</option>
						{#if blank && blank}
							{#each blank.choices as choice, ci}<option value={ci}>{choice}</option>{/each}
						{/if}
					</select>
				{:else}
					{@const tblank = step.blanks.find((b) => b.id === blankId)}
					<label class="sr-only" for={'recall-text-' + blankId}>Blank {blankIndex(blankId)}</label>
					<input
						id={'recall-text-' + blankId}
						type="text"
						value={textAnswers[blankId] ?? ''}
						disabled={locked}
						oninput={(e) => handleText(blankId, e)}
						aria-describedby={tblank && tblank.hint && !examMode ? 'recall-hint-' + blankId : undefined}
						class="mx-1 inline-block min-h-11 w-40 max-w-full rounded border border-neutral-400 dark:border-neutral-600 bg-white dark:bg-pine-800 px-2 py-0.5 align-baseline text-sm text-neutral-900 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
					/>
					{#if tblank && tblank.hint && !examMode}<span id={'recall-hint-' + blankId} class="text-sm text-neutral-600 dark:text-neutral-400">{tblank.hint}</span>{/if}
				{/if}
			{:else}<span>{part}</span>{/if}
		{/each}
	</p>

	<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
		{#if !examMode && (checked || revealed)}
			<ul class={checkedBoxClass}>
				{#each step.blanks as blank, bi}
					{#if revealed}
						<li>Revealed blank {bi + 1}: {#if step.mode === 'choice'}{revealedChoiceAnswer(blank.id)}{#if blankWhyText(blank.id)}. <SayText text={blankWhyText(blank.id)} allowLinks />{/if}{:else}{revealedTextAnswer(blank.id)}{/if}</li>
					{:else if isBlankCorrect(blank.id)}
						<li><span class="font-semibold text-emerald-600 dark:text-emerald-400" aria-hidden="true">✓</span> Blank {bi + 1}: correct.</li>
					{:else}
						<li><span class="font-semibold text-red-500 dark:text-red-400" aria-hidden="true">!</span> Blank {bi + 1}: not yet.{#if blankWhyText(blank.id)} <SayText text={blankWhyText(blank.id)} allowLinks />{/if}</li>
					{/if}
				{/each}
				{#if allCorrect}<li class="font-medium">All blanks correct.</li>{/if}
			</ul>
		{:else if skipped && !examMode}
			<p class="rounded-lg bg-neutral-100 dark:bg-pine-800 p-3 text-sm text-neutral-800 dark:text-neutral-200">Task skipped. You can continue.</p>
		{/if}
	</div>

	{#if !locked && !done}
		<div class="mt-4 flex flex-wrap gap-2">
			<button
				type="submit"
				data-primary-action="check"
				disabled={!allAnswered}
				aria-describedby={!allAnswered ? 'recall-check-hint' : undefined}
				class="rounded-lg bg-emerald-700 px-4 py-2 min-h-11 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
			>Check</button>
			{#if !allAnswered}<p id="recall-check-hint" class="self-center text-xs text-neutral-600 dark:text-neutral-400">{step.mode === 'choice' ? 'Pick an answer for every blank first.' : 'Fill in every blank first.'}</p>{/if}
			{#if checked && !examMode}
				<button
					type="button"
					onclick={reveal}
					class="rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 min-h-11 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
				>Reveal</button>
			{/if}
			{#if !examMode}
			<button
				type="button"
				onclick={onSkip}
				class="rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 min-h-11 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
			>Skip task</button>
			{/if}
		</div>
	{/if}
</form>

{#if closing}
	{#if step.nextConcept}
		<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">Next concept: {#if nextConcept && nextConcept.slug === step.nextConcept}<a href={nextConcept.href} class="text-emerald-700 underline dark:text-emerald-400 rounded-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{nextConcept.title}</a>{:else}{step.nextConcept}{/if}</p>
	{/if}
	{#if sources.length > 0}
		<div class="mt-4">
			<p class="text-sm font-medium text-neutral-700 dark:text-neutral-300">Official docs</p>
			<ul class="mt-1 space-y-1 text-sm">
				{#each sources as source}
					<li><a href={source} target="_blank" rel="noreferrer" class="break-all text-emerald-800 underline dark:text-emerald-300 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">{source}</a></li>
				{/each}
			</ul>
		</div>
	{/if}
	<div aria-live="polite" aria-atomic="true" class="mt-5 min-h-6">
		{#if submitted}
			<p class="rounded-lg bg-neutral-100 dark:bg-pine-800 p-3 text-sm text-neutral-800 dark:text-neutral-200">Exam submitted.</p>
		{:else if finished}
			<p class="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">{probe ? 'Concept tested out.' : 'Lesson finished.'}</p>
		{:else}
			<button
				type="button"
				disabled={!done}
				aria-describedby={!done ? 'recall-finish-hint' : undefined}
				onclick={onFinish}
				class="rounded-lg bg-emerald-700 px-5 py-2 min-h-11 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
			>{examMode ? 'Submit exam' : 'Finish lesson'}</button>
			{#if !done}<p id="recall-finish-hint" class="mt-2 text-xs text-neutral-600 dark:text-neutral-400">{examMode ? 'Press Check to record your answer, then submit the exam.' : 'Check your recall, reveal it, or skip the task to finish.'}</p>{/if}
		{/if}
	</div>
{/if}

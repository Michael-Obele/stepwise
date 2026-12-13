<script lang="ts">
	// Shared reorder surface for parsons (two-region: tray + program) and order (single list).
	// Keyboard-first by contract (design 3.1/3.6): every action is a native button.
	// HTML5 drag between regions is an enhancement only; no action depends on it.
	import { tick } from 'svelte';
	import SayText from './SayText.svelte';
	import { runCode } from '../../remote/index';
	import { encodeRunnerCode, runProfileForLang, runSnippet } from '../../runner/clientRun';
	import { hasEntrypoint } from '../../runner/entrypoint';
	import type { RunResult } from '../../runner/profiles';
	import { buildAssembledCode } from '../../runner/snippet';
	import OutputPanel from './OutputPanel.svelte';
	import ShowAnswerGate from './ShowAnswerGate.svelte';

	import type { HighlightedCode, HighlightToken } from '../../content/types';

	type Item = { id: string; label: string; highlightedCode?: HighlightedCode };
	let {
		items,
		mode,
		solutionOrder,
		acceptOrders = [],
		distractorWhy = {},
		explanation,
		expectedOutput = undefined,
		placed,
		checked,
		revealed,
		skipped,
		showAnswerAvailable = false,
		examMode = false,
		lang = undefined,
		onPlacedChange,
		onCheck,
		onReveal
	}: {
		items: Item[];
		mode: 'parsons' | 'order';
		solutionOrder: string[];
		acceptOrders?: string[][];
		distractorWhy?: Record<string, string>;
		explanation: string;
		expectedOutput?: string;
		placed: string[];
		checked: boolean;
		revealed: boolean;
		skipped: boolean;
		showAnswerAvailable?: boolean;
		examMode?: boolean;
		// Run is parsons-only: ParsonsStep passes step.lang. Order items are
		// prose event labels, not code, so OrderStep passes no lang and the
		// run block never renders there.
		lang?: string;
		onPlacedChange: (placed: string[]) => void;
		onCheck: () => void;
		onReveal: () => void;
	} = $props();

	const byId = $derived(new Map(items.map((it) => [it.id, it])));
	const labelOf = (id: string) => byId.get(id)?.label ?? id;
	const tray = $derived(items.filter((it) => !placed.includes(it.id)));
	const acceptable = $derived([solutionOrder, ...acceptOrders]);
	const correct = $derived(acceptable.some((ord) => ord.length === placed.length && ord.every((id, i) => placed[i] === id)));
	const misplacedCount = $derived(placed.filter((id, i) => solutionOrder[i] !== undefined && id !== solutionOrder[i]).length);
	const unplacedSolution = $derived(solutionOrder.filter((id) => !placed.includes(id)));
	const locked = $derived(revealed || skipped);
	const doneCorrect = $derived(!examMode && checked && correct);
	// Assembled run: placed non-distractor lines in current order, shown
	// once every solution line is placed. Exam stays run-free (output
	// would reveal the assembled program). Runs never check or persist.
	const profile = $derived(lang !== undefined ? runProfileForLang(lang) : null);
	const assembledCode = $derived(
		buildAssembledCode(
			items.map((it) => ({ id: it.id, text: it.label })),
			placed,
			Object.keys(distractorWhy),
		),
	);
	const allSolutionPlaced = $derived(solutionOrder.length > 0 && solutionOrder.every((id) => placed.includes(id)));
	const runnable = $derived(lang !== undefined && hasEntrypoint(lang, assembledCode));
	let busy = $state(false);
	let result = $state<RunResult | undefined>(undefined);
	let via = $state<string | undefined>(undefined);
	let prevCode = '';
	$effect(() => {
		if (prevCode !== '' && prevCode !== assembledCode) {
			result = undefined;
			via = undefined;
		}
		prevCode = assembledCode;
	});
	async function execute() {
		if (!profile || busy || !runnable) return;
		const code = assembledCode;
		busy = true;
		result = undefined;
		via = undefined;
		try {
			const outcome = await runSnippet({
				profile,
				code,
				submitToServer: async () => {
					runCode.fields.profile.set(profile);
					runCode.fields.code.set(encodeRunnerCode(code));
					runCode.fields.testFiles.set('{}');
					runCode.fields.files.set('{}');
					runCode.fields.argv.set('[]');
					runCode.fields.stdin.set(JSON.stringify(''));
					await tick();
					await runCode.submit();
					return runCode.result;
				},
			});
			result = outcome.result;
			via = outcome.via;
		} finally {
			busy = false;
		}
	}

	let announcement = $state('');
	function announce(msg: string) {
		announcement = msg;
	}

	function place(id: string) {
		if (locked || placed.includes(id)) return;
		const next = [...placed, id];
		onPlacedChange(next);
		if (mode === 'parsons') announce('Placed "' + labelOf(id) + '". Position ' + next.length + ' of ' + solutionOrder.length + '.');
	}
	function removeToTray(id: string) {
		if (locked) return;
		onPlacedChange(placed.filter((x) => x !== id));
		announce('Removed "' + labelOf(id) + '" to the tray.');
	}
	function move(id: string, dir: -1 | 1) {
		if (locked) return;
		const i = placed.indexOf(id);
		const j = i + dir;
		if (i < 0 || j < 0 || j >= placed.length) return;
		const next = [...placed];
		next[i] = placed[j];
		next[j] = placed[i];
		onPlacedChange(next);
		announce('"' + labelOf(id) + '" is now position ' + (j + 1) + ' of ' + next.length + '.');
	}
	function reveal() {
		onPlacedChange([...solutionOrder]);
		onReveal();
		announce('Revealed. The correct order is shown.');
	}

	// Drag enhancement: rows are draggable, drop targets are the tray and each placed row.
	function dragStart(event: DragEvent, id: string) {
		event.dataTransfer?.setData('text/plain', id);
		if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
	}
	function dragOver(event: DragEvent) {
		event.preventDefault();
	}
	function dropOnPlaced(event: DragEvent, beforeId: string | null) {
		event.preventDefault();
		if (locked) return;
		const id = event.dataTransfer?.getData('text/plain');
		if (!id || !byId.has(id)) return;
		// From the tray (parsons) this places the line; within the list it moves the item.
		let next = placed.filter((x) => x !== id);
		if (beforeId !== null && beforeId !== id) {
			const at = next.indexOf(beforeId);
			next.splice(at === -1 ? next.length : at, 0, id);
		} else {
			next.push(id);
		}
		onPlacedChange(next);
		announce('"' + labelOf(id) + '" is now position ' + (next.indexOf(id) + 1) + ' of ' + next.length + '.');
	}
	function dropOnTray(event: DragEvent) {
		event.preventDefault();
		if (locked || mode === 'order') return;
		const id = event.dataTransfer?.getData('text/plain');
		if (!id) return;
		onPlacedChange(placed.filter((x) => x !== id));
		announce('Removed "' + labelOf(id) + '" to the tray.');
	}

	function validTokenLines(label: string, hc: HighlightedCode | undefined): HighlightToken[][] | null {
		if (!hc) return null;
		const textLines = label.split('\n');
		if (hc.lines.length !== textLines.length) return null;
		for (let i = 0; i < textLines.length; i++) {
			if ((hc.lines[i] ?? []).map((t) => t.text).join('') !== textLines[i]) return null;
		}
		return hc.lines;
	}

	const btn =
		'inline-flex min-h-11 items-center rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-3 py-1.5 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40';
	const rowText = $derived(mode === 'parsons' ? 'font-mono text-sm whitespace-pre' : 'text-sm');
</script>

{#snippet codeTokens(label: string, hc: HighlightedCode | undefined)}{@const tokenLines = validTokenLines(label, hc)}{#if tokenLines}{#each tokenLines as tls, ti}{#if ti > 0}{'\n'}{/if}{#each tls as token}{#if token.light}<span class="sw-token" style="--sw-light:{token.light}{token.dark ? ';--sw-dark:' + token.dark : ''}">{token.text}</span>{:else}{token.text}{/if}{/each}{#if tls.length === 0}{' '}{/if}{/each}{:else}{label}{/if}{/snippet}

<p aria-live="polite" aria-atomic="true" class="sr-only">{announcement}</p>

{#if mode === 'parsons'}
	<h3 class="mb-2 font-medium">Lines to place</h3>
	<ul
		class="space-y-2 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600 p-3"
		aria-label="Lines to place"
		ondragover={dragOver}
		ondrop={(e) => dropOnTray(e)}
	>
		{#each tray as item (item.id)}
			<li
				class="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 px-3 py-2"
				draggable={!locked}
				ondragstart={(e) => dragStart(e, item.id)}
			>
				<button type="button" class={btn} disabled={locked} aria-label={'Place: ' + item.label} onclick={() => place(item.id)}>Place</button>
				<span class={rowText}>{@render codeTokens(item.label, item.highlightedCode)}</span>
			</li>
		{:else}
			<li class="text-sm text-neutral-600 dark:text-neutral-400">Tray is empty. Every line is in your program.</li>
		{/each}
	</ul>
{/if}

{#if mode === 'parsons'}
	<h3 class="mb-2 mt-5 font-medium">Your program</h3>
{:else}
	<h3 class="mb-2 font-medium">Put these in order</h3>
{/if}
<ol
	class="space-y-2"
	aria-label={mode === 'parsons' ? 'Your program' : 'Items in order'}
	ondragover={dragOver}
	ondrop={(e) => dropOnPlaced(e, null)}
>
	{#each placed as id, i (id)}
		<li
			class="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-700/40 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950 px-3 py-2"
			draggable={!locked}
			ondragstart={(e) => dragStart(e, id)}
			ondragover={dragOver}
			ondrop={(e) => dropOnPlaced(e, id)}
		>
			<span class="w-7 shrink-0 text-right font-mono text-xs text-neutral-600 dark:text-neutral-300" aria-hidden="true">{i + 1}.</span>
			<span class="min-w-0 flex-1 {rowText}">{@render codeTokens(labelOf(id), byId.get(id)?.highlightedCode)}</span>
			<button type="button" class={btn} disabled={locked || i === 0} aria-label={'Move "' + labelOf(id) + '" up'} onclick={() => move(id, -1)}>Move up</button>
			<button type="button" class={btn} disabled={locked || i === placed.length - 1} aria-label={'Move "' + labelOf(id) + '" down'} onclick={() => move(id, 1)}>Move down</button>
			{#if mode === 'parsons'}
				<button type="button" class={btn} disabled={locked} aria-label={'Remove to tray: ' + labelOf(id)} onclick={() => removeToTray(id)}>Remove to tray</button>
			{/if}
		</li>
	{:else}
		<li class="rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600 p-3 text-sm text-neutral-600 dark:text-neutral-400">
			Place lines from the tray to build your program.
		</li>
	{/each}
</ol>

<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
	{#if !examMode && revealed}
		<div class="rounded-lg bg-neutral-100 p-3 text-sm text-neutral-800 dark:bg-pine-800 dark:text-neutral-200">
			<p class="font-medium">Revealed.</p>
			<SayText text={explanation} allowLinks />
			{#if mode === 'order'}
				<ol class="mt-2 list-decimal space-y-1 pl-5">
					{#each solutionOrder as id}<li>{labelOf(id)}</li>{/each}
				</ol>
			{/if}
			{#if expectedOutput !== undefined}<p class="mt-2">Expected output: {expectedOutput}</p>{/if}
		</div>
	{:else if skipped && !examMode}
		<div class="rounded-lg bg-neutral-100 dark:bg-pine-800 p-3 text-sm text-neutral-800 dark:text-neutral-200">
			<p class="font-medium">Task skipped.</p>
			<SayText text={explanation} allowLinks />
			{#if expectedOutput !== undefined}<p class="mt-2">Expected output: {expectedOutput}</p>{/if}
		</div>
	{:else if doneCorrect}
		<div class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
			<p class="font-medium"><span class="text-emerald-600 dark:text-emerald-400" aria-hidden="true">✓</span> Correct.</p>
			<SayText text={explanation} allowLinks />
			{#if expectedOutput !== undefined}<p class="mt-2">Expected output: {expectedOutput}</p>{/if}
		</div>
	{:else if checked && !examMode}
		<ul class="space-y-1 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-950 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
			{#if unplacedSolution.length > 0}<li><span class="font-semibold text-red-500 dark:text-red-400" aria-hidden="true">!</span> {unplacedSolution.length} of {solutionOrder.length} lines are not placed yet: {unplacedSolution.map(labelOf).join(', ')}.</li>{/if}
			{#if mode === 'order'}
				<li>
					<span class="font-semibold text-red-500 dark:text-red-400" aria-hidden="true">!</span> Not yet in order. {misplacedCount} of {solutionOrder.length} positions are wrong:
					<ul class="mt-1 list-disc space-y-1 pl-5">
						{#each placed as id, oi}
							{#if solutionOrder[oi] !== undefined && id !== solutionOrder[oi]}
								<li>"{labelOf(id)}" is at position {oi + 1}; it belongs at position {solutionOrder.indexOf(id) + 1}.</li>
							{/if}
						{/each}

					</ul>
				</li>
			{:else}
				{#each placed as id, i}
					{#if distractorWhy[id]}
						<li><span class="font-semibold text-red-500 dark:text-red-400" aria-hidden="true">!</span> "{labelOf(id)}" does not belong in this program. <SayText text={distractorWhy[id]} allowLinks /></li>
					{:else if solutionOrder[i] !== undefined && id !== solutionOrder[i]}
						<li><span class="font-semibold text-red-500 dark:text-red-400" aria-hidden="true">!</span> "{labelOf(id)}" is at position {i + 1}; it belongs at position {solutionOrder.indexOf(id) + 1}.</li>
					{/if}
				{/each}

			{/if}
		</ul>
	{/if}
</div>

<div class="mt-4 flex flex-wrap gap-2">
	{#if !locked && !doneCorrect}
		<button
			type="button"
			data-primary-action="check"
			disabled={mode === 'parsons' && placed.length === 0}
			aria-describedby={mode === 'parsons' && unplacedSolution.length > 0 ? 'reorder-check-hint' : undefined}
			onclick={onCheck}
			class="rounded-lg bg-emerald-700 px-4 py-2 min-h-11 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
		>Check</button>
	{#if mode === 'parsons' && unplacedSolution.length > 0}<p id="reorder-check-hint" class="self-center text-xs text-neutral-600 dark:text-neutral-400">Place every solution line first.</p>{/if}
	{/if}
</div>

<ShowAnswerGate visible={showAnswerAvailable && !examMode && !locked && !doneCorrect} onShowAnswer={reveal} />

{#if !examMode && lang !== undefined && allSolutionPlaced}
	{#if profile === null}
		<div class="mt-3"><OutputPanel title="Output" result={{ kind: 'skipped', reason: 'No runner for this language yet. This code cannot run here.' }} /></div>
	{:else}
		<form {...runCode} class="hidden" aria-hidden="true">
			<input {...runCode.fields.profile.as('text', 'go-run')} />
			<input {...runCode.fields.code.as('text', '')} />
			<input {...runCode.fields.testFiles.as('text', '{}')} />
			<input {...runCode.fields.files.as('text', '{}')} />
			<input {...runCode.fields.argv.as('text', '[]')} />
			<input {...runCode.fields.stdin.as('text', '')} />
		</form>
		<div class="mt-3 flex flex-col items-start gap-1">
			<button
				type="button"
				disabled={busy || !runnable}
				aria-describedby={!runnable ? 'reorder-run-hint' : undefined}
				onclick={() => void execute()}
				class="rounded-lg bg-neutral-900 px-4 py-2 min-h-11 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
			>{busy ? 'Running…' : 'Run'}</button>
			{#if !runnable}<p id="reorder-run-hint" class="max-w-xs text-xs text-neutral-600 dark:text-neutral-400">This example is not a complete program to run.</p>{/if}
		</div>
		<p class="sr-only" aria-live="polite">{busy ? 'Running. Please wait.' : ''}</p>
		{#if result}
			<div class="mt-3"><OutputPanel title="Output" {result} {via} onRetry={() => void execute()} /></div>
		{/if}
	{/if}
{/if}

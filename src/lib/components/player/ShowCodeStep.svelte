<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { ShowCodeStep } from '../../content/types';
	import { runCode } from '../../remote/index';
	import { encodeRunnerCode, runProfileForLang, runSnippet } from '../../runner/clientRun';
	import { hasEntrypoint } from '../../runner/entrypoint';
	import type { RunResult } from '../../runner/profiles';
	import CodeBlock from './CodeBlock.svelte';
	import CompanionPairing from './CompanionPairing.svelte';
	import OutputPanel from './OutputPanel.svelte';
	import SayText from './SayText.svelte';
	let { step, focusIndex }: { step: ShowCodeStep; focusIndex: number } = $props();
	const lineCount = $derived(step.code.split('\n').length);
	const highlighted = $derived.by(() => {
		const range = step.focus[focusIndex];
		if (!range) return [] as number[];
		// Clamp to the code: shipped content has a few ranges past the last line (checker warns).
		const from = Math.max(1, range.lines[0]);
		const to = Math.min(lineCount, range.lines[1]);
		const out: number[] = [];
		for (let n = from; n <= to; n++) out.push(n);
		return out;
	});
	const current = $derived(step.focus[focusIndex]);

	// Try-it mode: local experimentation only; never persisted or graded.
	// Edits survive Back to reading while this step stays mounted and are
	// discarded on step change (Player keys steps by index; trackedStep
	// also resets if the step prop changes within one mount).
	let trying = $state(false);
	let tryText = $state(untrack(() => step.code));
	let busy = $state(false);
	let result = $state<RunResult | undefined>(undefined);
	let via = $state<string | undefined>(undefined);
	let trackedStep = step;
	$effect(() => {
		if (step !== trackedStep) {
			trackedStep = step;
			trying = false;
			tryText = step.code;
			busy = false;
			result = undefined;
			via = undefined;
		}
	});
	const profile = $derived(runProfileForLang(step.lang));
	const noRunner = $derived(profile === null);
	const runnable = $derived(hasEntrypoint(step.lang, tryText));

	// Shared snippet runner (companion first, app-server fallback);
	// the submit callback is component-bound (remote form fields + tick).
	async function execute() {
		if (!profile || busy || !runnable) return;
		const text = tryText;
		busy = true;
		result = undefined;
		via = undefined;
		try {
			const outcome = await runSnippet({
				profile,
				code: text,
				submitToServer: async () => {
					runCode.fields.profile.set(profile);
					runCode.fields.code.set(encodeRunnerCode(text));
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
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
{#if trying}
	<textarea
		bind:value={tryText}
		disabled={busy}
		rows={lineCount}
		wrap="off"
		spellcheck="false"
		aria-label="Try-it code editor"
		class="w-full overflow-x-auto rounded-lg border border-neutral-300 bg-white p-3 font-mono text-sm leading-6 whitespace-pre text-neutral-900 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none disabled:opacity-40"
	></textarea>
	{#if !noRunner}
		<form {...runCode} class="hidden" aria-hidden="true">
			<input {...runCode.fields.profile.as('text', 'go-run')} />
			<input {...runCode.fields.code.as('text', '')} />
			<input {...runCode.fields.testFiles.as('text', '{}')} />
			<input {...runCode.fields.files.as('text', '{}')} />
			<input {...runCode.fields.argv.as('text', '[]')} />
			<input {...runCode.fields.stdin.as('text', '')} />
		</form>
	{/if}
	<div class="mt-3 flex flex-wrap items-start gap-2">
		{#if !noRunner}
			<div class="flex flex-col items-start gap-1">
				<button
					type="button"
					data-primary-action="run"
					disabled={busy || !runnable}
					aria-describedby={!runnable ? 'showcode-run-hint' : undefined}
					onclick={() => void execute()}
					class="rounded-lg bg-neutral-900 px-4 py-2 min-h-11 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
				>{busy ? 'Running…' : 'Run'}</button>
				{#if !runnable}<p id="showcode-run-hint" class="max-w-xs text-xs text-neutral-600 dark:text-neutral-400">This example is not a complete program to run.</p>{/if}
			</div>
		{/if}
		<button
			type="button"
			disabled={busy}
			onclick={() => { trying = false; }}
			class="rounded-lg border border-neutral-300 bg-white px-4 py-2 min-h-11 font-medium text-neutral-900 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
		>Back to reading</button>
	</div>
	<p class="sr-only" aria-live="polite">{busy ? 'Running. Please wait.' : ''}</p>
	{#if noRunner}
		<div class="mt-3"><OutputPanel title="Output" result={{ kind: 'skipped', reason: 'No runner for this language yet. This example cannot run here.' }} /></div>
	{:else if result}
		<div class="mt-3"><OutputPanel title="Output" {result} {via} onRetry={() => void execute()} /></div>
	{/if}
	{#if step.expectedOutput}
		<p class="mt-2 text-xs whitespace-pre-wrap text-neutral-500 dark:text-neutral-400">Lesson output: {step.expectedOutput}</p>
	{/if}
	{#if !noRunner}<CompanionPairing />{/if}
{:else}
	<CodeBlock code={step.code} lang={step.lang} highlightedCode={step.highlightedCode} {highlighted} />
	{#if current}
		<div aria-live="polite" aria-atomic="true" class="mt-3">
			{#if current.goal}<p class="font-medium text-neutral-900 dark:text-neutral-100">{current.goal}</p>{/if}
			<p class="text-sm text-neutral-700 dark:text-neutral-300">{current.note}</p>
		</div>
	{/if}
	{#if focusIndex < step.focus.length - 1}
		<p class="mt-2 text-xs text-neutral-500 dark:text-neutral-400">Press Next to highlight the next part.</p>
	{/if}
	<div class="mt-3">
		<button
			type="button"
			onclick={() => { trying = true; }}
			class="rounded-lg border border-neutral-300 bg-white px-4 py-2 min-h-11 font-medium text-neutral-900 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
		>Try it</button>
	</div>
{/if}

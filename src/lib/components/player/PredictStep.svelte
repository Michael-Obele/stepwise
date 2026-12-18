<script lang="ts">
	import { tick } from 'svelte';
import { Button } from '#lib/components/ui/button/index.js';
	import SayText from './SayText.svelte';
	import type { PredictStep } from '#lib/content/types';
	import { runCode } from '#lib/remote/index';
	import { encodeRunnerCode, runProfileForLang, runSnippet } from '#lib/runner/clientRun';
	import { hasEntrypoint } from '#lib/runner/entrypoint';
	import type { RunResult } from '#lib/runner/profiles';
	import CodeBlock from './CodeBlock.svelte';
	import ChoiceList from './ChoiceList.svelte';
	import OutputPanel from './OutputPanel.svelte';
	import DocsLine from './DocsLine.svelte';
	import { choiceFeedback, revealedChoiceFeedback } from './feedback';
	import ShowAnswerGate from './ShowAnswerGate.svelte';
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
	}: { step: PredictStep; picked: number | undefined; name: string; sources?: string[]; onPick: (index: number) => void; examMode?: boolean; skipped?: boolean; showAnswerAvailable?: boolean; onShowAnswer?: () => void } = $props();
	const feedback = $derived(examMode ? '' : skipped ? revealedChoiceFeedback(step) : choiceFeedback(step, picked));
	const profile = $derived(runProfileForLang(step.lang));
	let busy = $state(false);
	let result = $state<RunResult | undefined>(undefined);
	let via = $state<string | undefined>(undefined);
	const noRunner = $derived(profile === null);
	const runnable = $derived(hasEntrypoint(step.lang, step.code));
	async function execute() {
		if (!profile || busy || !runnable) return;
		busy = true;
		result = undefined;
		via = undefined;
		try {
			const outcome = await runSnippet({
				profile,
				code: step.code,
				submitToServer: async () => {
					runCode.fields.profile.set(profile);
					runCode.fields.code.set(encodeRunnerCode(step.code));
					runCode.fields.testFiles.set('{}');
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
<DocsLine {sources} />
<div class="mb-4"><CodeBlock code={step.code} lang={step.lang} highlightedCode={step.highlightedCode} /></div>
<p class="mb-3 font-medium">{step.question}</p>
<ChoiceList choices={step.choices} selected={picked} {name} legend={step.question} {feedback} onSelect={onPick} correctIndex={step.answerIndex} revealed={skipped && !examMode} />
<ShowAnswerGate visible={showAnswerAvailable && !examMode && !skipped} {onShowAnswer} />
{#if picked === undefined}<p class="mt-4 text-xs text-neutral-600 dark:text-neutral-400">{examMode ? 'Pick an answer to continue.' : 'Pick an answer first. Run appears after you choose.'}</p>{/if}
{#if picked !== undefined && !examMode && noRunner}
	<div class="mt-4"><OutputPanel title="Output" result={{ kind: 'skipped', reason: 'No runner for this language yet. Your prediction above still counts; this code cannot run here yet.' }} /></div>
{:else if picked !== undefined && !examMode}
	<div class="mt-4">
		<div class="flex flex-col items-start gap-1">
			<Button variant="default"
				type="button"
				data-primary-action="run"
				disabled={busy || !runnable}
				aria-describedby={!runnable ? 'predict-run-hint' : undefined}
				onclick={() => void execute()}
				class="rounded-md bg-neutral-900 px-4 py-2 min-h-11 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 hover:bg-neutral-900 dark:hover:bg-neutral-100"
			>{busy ? 'Running…' : 'Run'}</Button>
			{#if !runnable}<p id="predict-run-hint" class="max-w-xs text-xs text-neutral-600 dark:text-neutral-400">This example is not a complete program to run.</p>{/if}
		</div>
		<p class="sr-only" aria-live="polite">{busy ? 'Running. Please wait.' : ''}</p>
	</div>
	<form {...runCode} class="hidden" aria-hidden="true">
		<input {...runCode.fields.profile.as('text', 'go-run')} />
		<input {...runCode.fields.code.as('text', '')} />
		<input {...runCode.fields.testFiles.as('text', '{}')} />
	</form>
	{#if result}
		<div class="mt-3"><OutputPanel title="Output" {result} {via} onRetry={() => void execute()} /></div>
	{/if}
{/if}

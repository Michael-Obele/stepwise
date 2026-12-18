<script lang="ts">
	import { tick } from 'svelte';
import { Button } from '#lib/components/ui/button/index.js';
	import type { TraceStep } from '#lib/content/types';
	import { runCode } from '#lib/remote/index';
	import { encodeRunnerCode, runProfileForLang, runSnippet } from '#lib/runner/clientRun';
	import { hasEntrypoint } from '#lib/runner/entrypoint';
	import type { RunResult } from '#lib/runner/profiles';
	import OutputPanel from './OutputPanel.svelte';
	import SayText from './SayText.svelte';
	import CodeBlock from './CodeBlock.svelte';
	import ChoiceList from './ChoiceList.svelte';
	import { choiceFeedback, revealedChoiceFeedback } from './feedback';
	import ShowAnswerGate from './ShowAnswerGate.svelte';
	let {
		step,
		picked,
		name,
		stage,
		onPick,
		examMode = false,
		skipped = false,
		showAnswerAvailable = false,
		onShowAnswer = () => {}
	}: {
		step: TraceStep;
		examMode?: boolean;
		picked: number | undefined;
		name: string;
		stage: number;
		onPick: (index: number) => void;
		skipped?: boolean;
		showAnswerAvailable?: boolean;
		onShowAnswer?: () => void;
	} = $props();

	const frame = $derived(step.frames[Math.min(stage, step.frames.length - 1)]);
	const isQuestionFrame = $derived(stage === step.questionFrame);
	// The asked value stays hidden at the question frame until the learner commits a choice.
	// A gated reveal (skipped) shows the asked value even before a pick.
	const hideAsked = $derived(isQuestionFrame && !skipped && (picked === undefined || examMode));
	const summary = $derived.by(() => {
		if (!frame) return '';
		const parts = frame.vars.map((v) => {
			if (hideAsked && v.name === step.questionVar) return v.name + ': predict this value';
			return v.name + ' is ' + v.value;
		});
		return 'After line ' + frame.afterLine + ': ' + parts.join(', ') + '.';
	});
	const feedback = $derived(examMode ? '' : skipped ? revealedChoiceFeedback(step) : choiceFeedback(step, picked));
	// Run only after a pick at/after the question frame; before that the
	// program output would answer the prediction. Exam stays run-free.
	// Runs never check or persist anything.
	const profile = $derived(runProfileForLang(step.lang));
	const noRunner = $derived(profile === null);
	const runnable = $derived(hasEntrypoint(step.lang, step.code));
	const runAvailable = $derived(!examMode && picked !== undefined && stage >= step.questionFrame);
	let busy = $state(false);
	let result = $state<RunResult | undefined>(undefined);
	let via = $state<string | undefined>(undefined);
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
								<span class="ml-2 rounded-md bg-amber-200 dark:bg-amber-900 px-2 py-0.5 text-xs font-semibold text-amber-950 dark:text-amber-100">predict this one</span>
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
		<ChoiceList choices={step.choices} selected={picked} {name} legend={step.question} {feedback} onSelect={onPick} correctIndex={step.answerIndex} revealed={skipped && !examMode} />
		<ShowAnswerGate visible={showAnswerAvailable && !examMode && !skipped} {onShowAnswer} />
		{#if picked === undefined}<p class="mt-2 text-xs text-neutral-600 dark:text-neutral-400">Pick an answer to unlock Next.</p>{/if}
	{:else if stage < step.questionFrame}
		<p class="text-xs text-neutral-500 dark:text-neutral-400">Press Next to step through the frames. The prediction question comes at frame {step.questionFrame + 1}.</p>
	{:else}
		<p class="text-xs text-neutral-500 dark:text-neutral-400">Press Back to return to the prediction question at frame {step.questionFrame + 1}.</p>
	{/if}

	{#if runAvailable}
		{#if noRunner}
			<div class="mt-4"><OutputPanel title="Output" result={{ kind: 'skipped', reason: 'No runner for this language yet. This code cannot run here yet.' }} /></div>
		{:else}
			<form {...runCode} class="hidden" aria-hidden="true">
				<input {...runCode.fields.profile.as('text', 'go-run')} />
				<input {...runCode.fields.code.as('text', '')} />
				<input {...runCode.fields.testFiles.as('text', '{}')} />
				<input {...runCode.fields.files.as('text', '{}')} />
				<input {...runCode.fields.argv.as('text', '[]')} />
				<input {...runCode.fields.stdin.as('text', '')} />
			</form>
			<div class="mt-4 flex flex-col items-start gap-1">
				<Button variant="default"
					type="button"
					disabled={busy || !runnable}
					aria-describedby={!runnable ? 'trace-run-hint' : undefined}
					onclick={() => void execute()}
					class="rounded-md bg-neutral-900 px-4 py-2 min-h-11 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 hover:bg-neutral-900 dark:hover:bg-neutral-100"
				>{busy ? 'Running…' : 'Run'}</Button>
				{#if !runnable}<p id="trace-run-hint" class="max-w-xs text-xs text-neutral-600 dark:text-neutral-400">This example is not a complete program to run.</p>{/if}
			</div>
			<p class="sr-only" aria-live="polite">{busy ? 'Running. Please wait.' : ''}</p>
			{#if result}
				<div class="mt-3"><OutputPanel title="Output" {result} {via} onRetry={() => void execute()} /></div>
			{/if}
		{/if}
	{/if}
{/if}

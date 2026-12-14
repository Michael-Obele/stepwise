<script lang="ts">
	import { tick, untrack } from 'svelte';
import { Button } from '../ui/button/index.js';
	import type { ShowCodeStep } from '../../content/types';
	import { runCode } from '../../remote/index';
	import { encodeRunnerCode, getCompanionToken, runProfileForLang, runSnippet } from '../../runner/clientRun';
	import { hasEntrypoint } from '../../runner/entrypoint';
	import type { RunResult } from '../../runner/profiles';
	import CodeBlock from './CodeBlock.svelte';
	import CodeEditor from './CodeEditor.svelte';
	import CompanionPairing from './CompanionPairing.svelte';
	import OutputPanel from './OutputPanel.svelte';
	import SayText from './SayText.svelte';
	import { getSettingValue, putSettingValue } from '../../progress/store';
	import AiExplainPanel from './AiExplainPanel.svelte';
	import { extractStepContext } from '../../ai/explain';
	let { step, focusIndex, storageKey, aiStorageKey, trackTitle, lessonTitle, examMode = false }: { step: ShowCodeStep; focusIndex: number; storageKey: string; aiStorageKey: string; trackTitle: string; lessonTitle: string; examMode?: boolean } = $props();

	const TRY_IT_CAP = 16000;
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

	// Try-it mode: local experimentation only; never graded. The edited code
	// persists per lesson step in the IDB settings store under storageKey
	// (stepwise:tryit:<track>:<lesson>:<stepIndex>, threaded in by Player),
	// so it survives navigation and remounts. A saved value wins over the
	// step's starter code on load. There is no reset-to-starter action in
	// this component ("Back to reading" only leaves try mode), so there is
	// no reset path that needs to delete the stored value.
	let trying = $state(false);
	let tryText = $state(untrack(() => step.code));
	let busy = $state(false);
	let result = $state<RunResult | undefined>(undefined);
	let via = $state<string | undefined>(undefined);
	// Load gate: autosave must not overwrite the stored text with starter
	// defaults before the saved value has had its chance to load.
	let tryLoaded = $state(false);
	let tryLoadSeq = 0;
	function loadTryIt(key: string, initialCode: string): void {
		const mySeq = ++tryLoadSeq;
		tryLoaded = false;
		void getSettingValue<unknown>(key)
			.then((saved) => {
				if (mySeq !== tryLoadSeq || key !== storageKey) return;
				// Saved text wins over the starter code, but never over code
				// the learner already typed before the load resolved.
				if (typeof saved === 'string' && saved.length <= TRY_IT_CAP && tryText === initialCode) {
					tryText = saved;
				}
			})
			.catch(() => {
				// Storage unavailable: the starter code stays.
			})
			.then(() => {
				if (mySeq === tryLoadSeq && key === storageKey) tryLoaded = true;
			});
	}
	loadTryIt(untrack(() => storageKey), untrack(() => step.code));
	// Debounced autosave of try-it edits (only after the load gate opens).
	$effect(() => {
		const text = tryText;
		const key = storageKey;
		if (!tryLoaded) return;
		const timer = setTimeout(() => {
			void putSettingValue(key, text.slice(0, TRY_IT_CAP)).catch(() => {
				// Storage unavailable: edits still work for this visit.
			});
		}, 400);
		return () => clearTimeout(timer);
	});
	let trackedStep = untrack(() => step);
	let trackedStorageKey = untrack(() => storageKey);
	$effect(() => {
		if (step !== trackedStep || storageKey !== trackedStorageKey) {
			trackedStep = step;
			trackedStorageKey = storageKey;
			trying = false;
			tryText = step.code;
			busy = false;
			result = undefined;
			via = undefined;
			loadTryIt(storageKey, step.code);
		}
	});
	const profile = $derived(runProfileForLang(step.lang));
	const noRunner = $derived(profile === null);
	const runnable = $derived(hasEntrypoint(step.lang, tryText));
	// Mirror RunStep/EditStep: open pairing when the latest try-it attempt
	// shows the companion is not set up. Never on ran/passed/failed results.
	const companionForceOpen = $derived.by(() => {
		if (!result) return false;
		if (result.kind === 'tool-missing') return true;
		if (result.kind !== 'skipped') return false;
		if (/companion|origin|token|pair|not configured/i.test(result.reason)) return true;
		return !getCompanionToken();
	});
	const aiContext = $derived(extractStepContext(step) + (tryText ? '\n\nCurrent code in the editor:\n' + tryText : ''));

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
	<CodeEditor
		bind:value={tryText}
		lang={step.lang}
		ariaLabel="Try-it code editor"
		minRows={lineCount}
		disabled={busy}
		class="w-full overflow-hidden rounded-lg border border-neutral-300 bg-white dark:border-pine-800 dark:bg-pine-800"
	/>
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
				<Button variant="default"
					type="button"
					data-primary-action="run"
					disabled={busy || !runnable}
					aria-describedby={!runnable ? 'showcode-run-hint' : undefined}
					onclick={() => void execute()}
					class="rounded-lg bg-neutral-900 px-4 py-2 min-h-11 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 hover:bg-neutral-900 dark:hover:bg-neutral-100"
				>{busy ? 'Running…' : 'Run'}</Button>
				{#if !runnable}<p id="showcode-run-hint" class="max-w-xs text-xs text-neutral-600 dark:text-neutral-400">This example is not a complete program to run.</p>{/if}
			</div>
		{/if}
		<Button variant="outline"
			type="button"
			disabled={busy}
			onclick={() => { trying = false; }}
			class="rounded-lg border border-neutral-300 bg-white px-4 py-2 min-h-11 font-medium text-neutral-900 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
		>Back to reading</Button>
	</div>
	<p class="sr-only" aria-live="polite">{busy ? 'Running. Please wait.' : ''}</p>
	{#if noRunner}
		<div class="mt-3"><OutputPanel title="Output" result={{ kind: 'skipped', reason: 'No runner for this language yet. This example cannot run here.' }} /></div>
	{:else if result}
		<div class="mt-3"><OutputPanel title="Output" {result} {via} pairingBelow onRetry={() => void execute()} /></div>
	{/if}
	{#if step.expectedOutput}
		<p class="mt-2 text-xs whitespace-pre-wrap text-neutral-500 dark:text-neutral-400">Lesson output: {step.expectedOutput}</p>
	{/if}
	{#if !noRunner}<CompanionPairing forceOpen={companionForceOpen} />{/if}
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
		<Button variant="outline"
			type="button"
			onclick={() => { trying = true; }}
			class="rounded-lg border border-neutral-300 bg-white px-4 py-2 min-h-11 font-medium text-neutral-900 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
		>Try it</Button>
	</div>
{/if}
{#if !examMode}
	<div class="mt-4"><AiExplainPanel trackTitle={trackTitle} lessonTitle={lessonTitle} stepType="showCode" contextText={aiContext} storageKey={aiStorageKey} /></div>
{/if}

<script lang="ts">
	import { tick, untrack } from 'svelte';
	import SayText from './SayText.svelte';
	import type { EditStep, Lesson } from '../../content/types';
	import { buildExerciseFolder } from '../../content/exerciseFolder';
	import { downloadZip } from '../../content/zip';
	import { runCode } from '../../remote/index';
	import { encodeRunnerCode, runProfileForLang, testProfileFor, tryCompanionRun } from '../../runner/clientRun';
	import type { ProfileName, RunResult } from '../../runner/profiles';
	import OutputPanel from './OutputPanel.svelte';
	import CompanionPairing from './CompanionPairing.svelte';
	let {
		step,
		value,
		skipped,
		verified,
		attested,
		trackId,
		lesson,
		stepIndex,
		onText,
		onSkip,
		onVerified,
		onAttested,
		attestedText = '',
		onCheckPress,
		examMode = false,
		onCheckAttempt
	}: {
		step: EditStep;
		value: string;
		skipped: boolean;
		verified: boolean;
		attested: boolean;
		trackId: string;
		lesson: Lesson;
		stepIndex: number;
		onText: (text: string) => void;
		onSkip: () => void;
		onVerified: () => void;
		onAttested: (pasteText: string) => void;
		attestedText?: string;
		onCheckPress?: () => void;
		examMode?: boolean;
		onCheckAttempt?: (passed: boolean) => void;
	} = $props();

	let textarea = $state<HTMLTextAreaElement | undefined>(undefined);
	const lineCount = $derived(value.split('\n').length);
	const gutterLines = $derived.by(() => {
		const out: number[] = [];
		for (let i = 1; i <= Math.max(lineCount, 6); i++) out.push(i);
		return out;
	});
	const runProfileName = $derived(runProfileForLang(step.lang));
	const testProfileName = $derived(testProfileFor(runProfileName));
	const mergedTests = $derived.by(() => {
		const merged: Record<string, string> = {};
		for (const t of step.tests) Object.assign(merged, t.files);
		return merged;
	});
	let busy = $state(false);
	let result = $state<RunResult | undefined>(undefined);
	let via = $state<string | undefined>(undefined);
	let paste = $state(untrack(() => attestedText));

	const noRunner = $derived(runProfileName === null);
	async function execute(profile: ProfileName | null, testFiles?: Record<string, string>): Promise<RunResult | undefined> {
		if (!profile) { result = { kind: 'skipped', reason: 'No runner for this language yet. You can still download the exercise folder, run the tests yourself, and submit as learner-attested.' }; via = 'No runner'; return result; }
		busy = true;
		result = undefined;
		via = undefined;
		try {
			const companion = await tryCompanionRun(profile, value, testFiles);
			if (companion) {
				result = companion;
				via = 'Ran via companion (127.0.0.1)';
				return companion;
			}
			runCode.fields.profile.set(profile);
			runCode.fields.code.set(encodeRunnerCode(value));
			runCode.fields.testFiles.set(JSON.stringify(testFiles ?? {}));
			await tick();
			try {
				await runCode.submit();
			} catch (err) {
				result = { kind: 'skipped', reason: 'Runner error: ' + (err instanceof Error ? err.message : String(err)) };
				via = 'Runner unavailable';
				return result;
			}
			const remoteResult = runCode.result;
			if (remoteResult) {
				result = remoteResult;
				via = 'Ran via app server';
				return remoteResult;
			}
			result = { kind: 'skipped', reason: 'The app server runner did not return a result. Start the dev server locally, pair the companion, download the exercise folder, or submit as learner-attested below.' };
			via = 'Runner unavailable';
			return result;
		} finally {
			busy = false;
		}
	}

	async function doCheck() {
		// L5/L6: snapshot the checked text at press time; a change during the
		// run cannot verify (the editor is also disabled while busy).
		const snapshot = value;
		onCheckPress?.();
		const checked = await execute(testProfileName, mergedTests);
		const passed = checked?.kind === 'tests-passed' && value === snapshot;
		onCheckAttempt?.(passed);
		if (passed) onVerified();
	}

	function downloadFolder() {
		const files = buildExerciseFolder(trackId, lesson, stepIndex);
		downloadZip(files, 'stepwise-' + trackId + '-' + lesson.id + '-step' + (stepIndex + 1) + '.zip');
	}

	function submitAttested() {
		if (paste.trim().length === 0) return;
		onAttested(paste);
	}

	async function replaceSelection(insert: string, ta: HTMLTextAreaElement) {
		const start = ta.selectionStart ?? ta.value.length;
		const end = ta.selectionEnd ?? start;
		const next = ta.value.slice(0, start) + insert + ta.value.slice(end);
		onText(next);
		await tick();
		if (textarea) {
			const pos = start + insert.length;
			textarea.focus();
			textarea.setSelectionRange(pos, pos);
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		const ta = event.currentTarget as HTMLTextAreaElement;
		textarea = ta;
		if (event.key === 'Tab') {
			event.preventDefault();
			void replaceSelection('    ', ta);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const start = ta.selectionStart ?? 0;
			const before = ta.value.slice(0, start);
			const lineStart = before.lastIndexOf('\n') + 1;
			const currentLine = before.slice(lineStart);
			const match = currentLine.match(/^[ \t]*/);
			const indent = match ? match[0] : '';
			const trimmed = currentLine.trimEnd();
			const extra = trimmed.endsWith('{') || trimmed.endsWith(':') ? '    ' : '';
			void replaceSelection('\n' + indent + extra, ta);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			ta.blur();
		}
	}

	function handleInput(event: Event) {
		onText((event.currentTarget as HTMLTextAreaElement).value);
	}

	async function resetStarter() {
		onText(step.starter);
		await tick();
		textarea?.focus();
	}
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<p class="mb-3 font-medium">Task: {step.task}</p>
{#if verified}
	<p class="mb-3"><span class="rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Verified</span></p>
{:else if attested}
	<p class="mb-3"><span class="rounded-full bg-sky-700 px-2 py-0.5 text-xs font-bold text-white">Attested</span></p>
{/if}

<div class="flex max-h-[30rem] min-w-0 overflow-auto rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100">
	<div aria-hidden="true" class="sticky left-0 z-10 shrink-0 bg-neutral-100 dark:bg-pine-900 px-3 py-3 text-right font-mono text-sm leading-6 text-neutral-500 dark:text-neutral-400 select-none">
		{#each gutterLines as n}<div>{n}</div>{/each}
	</div>
	<textarea
		bind:this={textarea}
		disabled={busy}
		{value}
		oninput={handleInput}
		onkeydown={handleKeydown}
		wrap="off"
		spellcheck="false"
		rows={Math.max(lineCount, 6)}
		aria-label="Code editor"
		class="min-w-[26rem] flex-1 resize-y bg-white dark:bg-pine-800 p-3 font-mono text-sm leading-6 whitespace-pre text-neutral-900 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-inset focus-visible:outline-none"
	></textarea>
</div>

<form {...runCode} class="hidden" aria-hidden="true">
	<input {...runCode.fields.profile.as('text', 'go-run')} />
	<input {...runCode.fields.code.as('text', '')} />
	<input {...runCode.fields.testFiles.as('text', '{}')} />
</form>

{#if noRunner}
	<div class="mt-3"><OutputPanel title="Output" result={{ kind: 'skipped', reason: 'No runner for this language yet. Download the exercise folder below, run its tests yourself, and submit as learner-attested.' }} /></div>
{:else if result}
	<div class="mt-3"><OutputPanel title="Output" {result} {via} onRetry={() => void execute(testProfileName, mergedTests)} /></div>
{/if}

<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
	{#if verified}<p class="text-sm text-neutral-700 dark:text-neutral-300">Check passed. This step is verified and Next is unlocked.</p>{/if}
	{#if attested && !verified}<p class="text-sm text-neutral-700 dark:text-neutral-300">Submitted as learner-attested. Next is unlocked; a later companion check can upgrade this to verified.</p>{/if}
	{#if skipped}<p class="text-sm text-neutral-700 dark:text-neutral-300">Task skipped. You can continue to the next step.</p>{/if}
</div>

<div class="mt-4 flex flex-wrap gap-2">
	<button
		type="button"
		onclick={resetStarter}
		class="rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
	>Reset starter</button>
	{#if !noRunner}<button
		type="button"
		disabled={busy}
		onclick={() => void execute(runProfileName)}
		class="rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
	>{busy ? 'Running…' : 'Run'}</button>
	<button
		type="button"
		data-primary-action="check"
		disabled={busy}
		onclick={() => void doCheck()}
		class="rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
	>{busy ? 'Checking…' : 'Check'}</button>{/if}
	<button
		type="button"
		onclick={downloadFolder}
		class="rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
	>Download exercise folder</button>
	{#if !skipped && !examMode}
		<button
			type="button"
			onclick={onSkip}
			class="rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
		>Skip task</button>
	{/if}
</div>

{#if !examMode}
<div class="mt-5 rounded-lg border border-neutral-200 dark:border-pine-800 p-3">
	<label for="manual-paste" class="text-sm font-medium">Manual mode</label>
	<p class="mt-1 text-xs text-neutral-600 dark:text-neutral-400">No runner available? Download the exercise folder above, run its check command locally, then paste your final code or test output here.</p>
	<textarea
		disabled={busy}
		id="manual-paste"
		bind:value={paste}
		rows={4}
		aria-label="Paste your local test output or final code"
		placeholder="Paste your local test output or final code"
		class="mt-2 w-full rounded-lg border border-neutral-300 bg-white p-2 font-mono dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 text-sm whitespace-pre-wrap focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
	></textarea>
	<button
		type="button"
		disabled={paste.trim().length === 0}
		onclick={submitAttested}
		class="mt-2 rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
	>Submit as learner-attested</button>
</div>
{/if}

<CompanionPairing />

<script lang="ts">
	import { tick, untrack } from 'svelte';
	import SayText from './SayText.svelte';
	import type { EditStep, Lesson } from '../../content/types';
	import { isFilesEdit } from '../../content/types';
	import { buildExerciseFolder } from '../../content/exerciseFolder';
	import { buildFixPrompt } from '../../content/fixprompt';
	import { downloadZip } from '../../content/zip';
	import { runCode } from '../../remote/index';
	import { encodeRunnerCode, getCompanionToken, runProfileForLang, testProfileFor, tryCompanionRun } from '../../runner/clientRun';
	import { hasEffectiveEntrypoint } from '../../runner/entrypoint';
	import { getSettingValue, putSettingValue } from '../../progress/store';
	import type { ProfileName, RunResult } from '../../runner/profiles';
	import OutputPanel from './OutputPanel.svelte';
	import DocsLine from './DocsLine.svelte';
	import EditorHighlight from './EditorHighlight.svelte';
	import CompanionPairing from './CompanionPairing.svelte';
	import AiExplainPanel from './AiExplainPanel.svelte';
	import ShowAnswerGate from './ShowAnswerGate.svelte';
	import CodeBlock from './CodeBlock.svelte';
	import { extractStepContext } from '../../ai/explain';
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
		valueFiles = undefined,
		onFilesText = undefined,
		onSkip,
		onVerified,
		onAttested,
		attestedText = '',
		onCheckPress,
		examMode = false,
		showAnswerAvailable = false,
		onCheckAttempt
	}: {
		step: EditStep;
		value: string;
		valueFiles?: Record<string, string>;
		onFilesText?: (path: string, text: string) => void;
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
		showAnswerAvailable?: boolean;
		onCheckAttempt?: (passed: boolean) => void;
	} = $props();

	let textarea = $state<HTMLTextAreaElement | undefined>(undefined);
	// Files mode (project-scale lessons): file-tab editor state per path. The
	// legacy single-textarea path below stays byte-identical for starter steps.
	const filesMode = $derived(isFilesEdit(step));
	const filePaths = $derived(isFilesEdit(step) ? Object.keys(step.starterFiles) : []);
	let activePath = $state<string | undefined>(
		untrack(() => (isFilesEdit(step) ? Object.keys(step.starterFiles)[0] : undefined)),
	);
	const activeText = $derived(filesMode && activePath ? (valueFiles?.[activePath] ?? '') : '');
	const lineCount = $derived((filesMode ? activeText : value).split('\n').length);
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
	// Demo-main inputs (library-style steps with no entrypoint): values persist
	// in the IDB settings store via the generic get/putSettingValue API, keyed
	// stepwise:demo:<track>:<lesson>:<stepIndex>. Defaults seed the fields.
	const demoSettingsKey = untrack(() => 'stepwise:demo:' + trackId + ':' + lesson.id + ':' + stepIndex);
	let demoValues = $state<Record<string, string>>(untrack(() => {
		const seeded: Record<string, string> = {};
		for (const inp of step.demo?.inputs ?? []) seeded[inp.id] = inp.default ?? '';
		return seeded;
	}));
	let lastRunUsedDemo = $state(false);
	void getSettingValue<Record<string, string>>(demoSettingsKey).then((saved) => {
		if (saved && typeof saved === 'object') {
			const next = { ...demoValues };
			for (const inp of step.demo?.inputs ?? []) {
				const v = saved[inp.id];
				if (typeof v === 'string') next[inp.id] = v;
			}
			demoValues = next;
		}
	}).catch(() => { /* storage unavailable: defaults stay */ });
	function handleDemoInput(id: string, event: Event) {
		const v = (event.currentTarget as HTMLInputElement).value;
		demoValues = { ...demoValues, [id]: v };
		void putSettingValue(demoSettingsKey, demoValues).catch(() => { /* storage unavailable */ });
	}
	const demoInputs = $derived(step.demo?.inputs ?? []);
	const editCodeForFixPrompt = $derived.by(() => {
		if (filesMode) {
			const order = [...filePaths, ...Object.keys(valueFiles ?? {}).filter((path) => !filePaths.includes(path))];
			return order.map((path) => '===== ' + path + ' =====\n' + (valueFiles?.[path] ?? '')).join('\n\n');
		}
		return value;
	});
	const aiContext = $derived(extractStepContext(step) + '\n\nCurrent code in the editor:\n' + editCodeForFixPrompt);
	const fixPrompt = $derived.by(() => {
		if (!result) return undefined;
		const errorText =
			result.kind === 'tests-failed'
				? result.detail
				: result.kind === 'ran' && result.stderr.trim().length > 0
					? [result.stdout, result.stderr].filter((part) => part.length > 0).join('\n')
					: '';
		if (!errorText) return undefined;
		return buildFixPrompt({
			title: lesson.title,
			trackId,
			stepType: 'edit',
			code: lastRunUsedDemo && step.demo ? editCodeForFixPrompt + '\n\n===== demo main (not in the editor) =====\n' + step.demo.main : editCodeForFixPrompt,
			errorText,
			lessonUrl: '/learn/' + trackId + '/' + lesson.id
		});
	});

	const noRunner = $derived(runProfileName === null);
	// Open pairing when the latest attempt shows the companion is not set up:
	// a missing tool, a skipped reason naming the companion/pairing, or any
	// skipped attempt with no token saved yet. Never on ran/passed/failed results.
	const companionForceOpen = $derived.by(() => {
		if (!result) return false;
		if (result.kind === 'tool-missing') return true;
		if (result.kind !== 'skipped') return false;
		if (/companion|origin|token|pair|not configured/i.test(result.reason)) return true;
		return !getCompanionToken();
	});
	// Run needs an entrypoint in the current editor text; library-code lessons
	// (e.g. a rust `pub fn` with no `main`) can only be checked, not run.
	const entryHasMain = $derived.by(() => {
		if (filesMode) return Object.values(valueFiles ?? {}).some((text) => hasEffectiveEntrypoint(step.lang, text, { filesMode: true }));
		return hasEffectiveEntrypoint(step.lang, value);
	});
	// Run needs an entrypoint in the current editor text, or a demo main that
	// supplies one; library-code lessons (e.g. a rust pub fn with no main) run
	// through their demo instead of only being checkable.
	const runnable = $derived(entryHasMain || !!step.demo);
	async function execute(profile: ProfileName | null, testFiles?: Record<string, string>): Promise<RunResult | undefined> {
		if (!profile) { result = { kind: 'skipped', reason: 'No runner for this language yet. You can still download the exercise folder, run the tests yourself, and submit as learner-attested.' }; via = 'No runner'; return result; }
		busy = true;
		result = undefined;
		via = undefined;
		try {
			const snapshotFiles = filesMode ? { ...(valueFiles ?? {}) } : undefined;
			const codeText = filesMode ? '' : value;
			// Demo applies to a Run (no testFiles) when the current entry code has
			// no effective entrypoint; its inputs ride stdin, one line each.
			const useDemo = testFiles === undefined && !!step.demo && !entryHasMain;
			lastRunUsedDemo = useDemo;
			const demoStdin = useDemo && step.demo?.inputs ? step.demo.inputs.map((inp) => demoValues[inp.id] ?? '').join('\n') : '';
			const extras = {
				...(snapshotFiles ? { files: snapshotFiles } : {}),
				...(useDemo ? { demoMain: step.demo?.main, stdin: demoStdin } : {}),
			};
			const companion = await tryCompanionRun(profile, codeText, testFiles, Object.keys(extras).length > 0 ? extras : undefined);
			if (companion) {
				result = companion;
				via = 'Ran via companion (127.0.0.1)';
				return companion;
			}
			runCode.fields.profile.set(profile);
			runCode.fields.code.set(encodeRunnerCode(filesMode ? '' : value));
			runCode.fields.testFiles.set(JSON.stringify(testFiles ?? {}));
			runCode.fields.files.set(JSON.stringify(filesMode ? (valueFiles ?? {}) : {}));
			runCode.fields.stdin.set(JSON.stringify(useDemo ? demoStdin : ''));
			runCode.fields.demoMain.set(JSON.stringify(useDemo ? step.demo?.main ?? '' : ''));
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
		const snapshotFiles = filesMode ? { ...(valueFiles ?? {}) } : undefined;
		onCheckPress?.();
		// Settle exactly once on every path (pass, test-fail, or throw), so an
		// exam submit waiting on this check is never left hanging.
		let settled = false;
		const settle = (passed: boolean): void => {
			if (settled) return;
			settled = true;
			onCheckAttempt?.(passed);
		};
		try {
			const checked = await execute(testProfileName, mergedTests);
			const passed =
				checked?.kind === 'tests-passed' &&
				(filesMode ? JSON.stringify(valueFiles ?? {}) === JSON.stringify(snapshotFiles) : value === snapshot);
			settle(passed);
			if (passed) onVerified();
		} catch (err) {
			if (settled) throw err;
			// Same error UI as a runner failure inside execute(): a skipped result.
			result = { kind: 'skipped', reason: 'Runner error: ' + (err instanceof Error ? err.message : String(err)) };
			via = 'Runner unavailable';
			settle(false);
		}
	}

	function downloadFolder() {
		const files = buildExerciseFolder(trackId, lesson, stepIndex);
		downloadZip(files, 'stepwise-' + trackId + '-' + lesson.id + '-step' + (stepIndex + 1) + '.zip');
	}

	function submitAttested() {
		if (paste.trim().length === 0) return;
		onAttested(paste);
	}

	// Show-answer escape hatch: Player's gate (2+ failed checks) makes the
	// gate visible; revealing records the step as skipped via onSkip, the
	// same callback as the Skip task button and FillStep's gate. Player
	// remounts steps per index ({#key index}), which resets this state.
	let revealed = $state(false);
	const solutionEntries = $derived(isFilesEdit(step) ? Object.entries(step.solutionFiles) : []);
	const legacySolution = $derived(isFilesEdit(step) ? undefined : step.solution);
	function revealAnswer() {
		revealed = true;
		onSkip();
	}

	async function replaceSelection(insert: string, ta: HTMLTextAreaElement, path?: string) {
		const start = ta.selectionStart ?? ta.value.length;
		const end = ta.selectionEnd ?? start;
		const next = ta.value.slice(0, start) + insert + ta.value.slice(end);
		if (filesMode && path && onFilesText) onFilesText(path, next);
		else onText(next);
		await tick();
		if (textarea) {
			const pos = start + insert.length;
			textarea.focus();
			textarea.setSelectionRange(pos, pos);
		}
	}

	function handleKeydown(event: KeyboardEvent, path?: string) {
		const ta = event.currentTarget as HTMLTextAreaElement;
		textarea = ta;
		// Plain Tab inserts spaces; Shift+Tab keeps native backward focus (Escape also exits).
		if (event.key === 'Tab' && !event.shiftKey) {
			event.preventDefault();
			void replaceSelection('    ', ta, path);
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
			void replaceSelection('\n' + indent + extra, ta, path);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			ta.blur();
		}
	}

	function handleInput(event: Event, path?: string) {
		const text = (event.currentTarget as HTMLTextAreaElement).value;
		if (filesMode && path && onFilesText) onFilesText(path, text);
		else onText(text);
	}

	async function selectFile(path: string) {
		activePath = path;
		await tick();
		textarea?.focus();
	}

	async function resetStarter() {
		if (isFilesEdit(step) && onFilesText) {
			for (const path of filePaths) onFilesText(path, step.starterFiles[path]);
		} else if ('starter' in step) {
			onText(step.starter);
		}
		await tick();
		textarea?.focus();
	}
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<p class="mb-3 font-medium">Task: {step.task}</p>
<DocsLine sources={lesson.sources} />
{#if verified}
	<p class="mb-3"><span class="rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Verified</span></p>
{:else if attested}
	<p class="mb-3"><span class="rounded-full bg-sky-700 px-2 py-0.5 text-xs font-bold text-white">Attested</span></p>
{/if}

{#if filesMode}
	<div role="tablist" aria-label="Files" class="mb-2 flex flex-wrap gap-2">
		{#each filePaths as path}
			<button
				type="button"
				role="tab"
				id={'edit-tab-' + path}
				aria-selected={path === activePath}
				aria-controls="edit-file-panel"
				disabled={busy}
				onclick={() => void selectFile(path)}
				class="inline-flex min-h-11 items-center rounded-lg border px-3 py-1.5 font-mono text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 {path === activePath ? 'border-emerald-700 bg-emerald-700 font-bold text-white' : 'border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100'}"
			>{path}</button>
		{/each}
	</div>
	<div id="edit-file-panel" role="tabpanel" aria-labelledby={activePath ? 'edit-tab-' + activePath : undefined} class="flex max-h-[30rem] min-w-0 overflow-auto rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100">
		<div aria-hidden="true" class="sticky left-0 z-10 shrink-0 bg-neutral-100 dark:bg-pine-900 px-3 py-3 text-right font-mono text-sm leading-6 text-neutral-500 dark:text-neutral-400 select-none">
			{#each gutterLines as n}<div>{n}</div>{/each}
		</div>
		<EditorHighlight
			bind:textareaEl={textarea}
			value={activeText}
			lang={step.lang}
			ariaLabel={'Code editor: ' + (activePath ?? '')}
			rows={lineCount}
			minRows={6}
			disabled={busy}
			resizable
			oninput={(event) => handleInput(event, activePath)}
			onkeydown={(event) => handleKeydown(event, activePath)}
			class="min-w-0 sm:min-w-[26rem] flex-1"
		/>
	</div>
{:else}
<div class="flex max-h-[30rem] min-w-0 overflow-auto rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100">
	<div aria-hidden="true" class="sticky left-0 z-10 shrink-0 bg-neutral-100 dark:bg-pine-900 px-3 py-3 text-right font-mono text-sm leading-6 text-neutral-500 dark:text-neutral-400 select-none">
		{#each gutterLines as n}<div>{n}</div>{/each}
	</div>
	<EditorHighlight
		bind:textareaEl={textarea}
		{value}
		lang={step.lang}
		ariaLabel="Code editor"
		rows={lineCount}
		minRows={6}
		disabled={busy}
		resizable
		oninput={handleInput}
		onkeydown={handleKeydown}
		class="min-w-0 sm:min-w-[26rem] flex-1"
	/>
</div>
{/if}

<form {...runCode} class="hidden" aria-hidden="true">
	<input {...runCode.fields.profile.as('text', 'go-run')} />
	<input {...runCode.fields.code.as('text', '')} />
	<input {...runCode.fields.testFiles.as('text', '{}')} />
	<input {...runCode.fields.files.as('text', '{}')} />
	<input {...runCode.fields.argv.as('text', '[]')} />
	<input {...runCode.fields.stdin.as('text', '')} />
	<input {...runCode.fields.demoMain.as('text', '')} />
</form>

{#if noRunner}
	<div class="mt-3"><OutputPanel title="Output" result={{ kind: 'skipped', reason: 'No runner for this language yet. Download the exercise folder below, run its tests yourself, and submit as learner-attested.' }} /></div>
{:else if result}
	<div class="mt-3"><OutputPanel title="Output" {result} {via} {fixPrompt} pairingBelow onRetry={() => void execute(testProfileName, mergedTests)} /></div>
{/if}

<p class="sr-only" aria-live="polite">{busy ? 'Running. Please wait.' : ''}</p>

<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
	{#if verified}<p class="text-sm text-neutral-700 dark:text-neutral-300">Check passed. This step is verified and Next is unlocked.</p>{/if}
	{#if attested && !verified}<p class="text-sm text-neutral-700 dark:text-neutral-300">Submitted as learner-attested. Next is unlocked; a later companion check can upgrade this to verified.</p>{/if}
	{#if skipped}<p class="text-sm text-neutral-700 dark:text-neutral-300">Task skipped. You can continue to the next step.</p>{/if}
</div>

{#if demoInputs.length > 0}
	<div class="mt-3 flex flex-col gap-2">
		{#each demoInputs as demoInput (demoInput.id)}
			<div class="flex flex-col gap-1 sm:flex-row sm:items-center">
				<label for={'demo-input-' + stepIndex + '-' + demoInput.id} class="text-sm font-medium text-neutral-700 dark:text-neutral-300 sm:w-40">{demoInput.label}</label>
				<input
					id={'demo-input-' + stepIndex + '-' + demoInput.id}
					type="text"
					autocapitalize="off"
					autocorrect="off"
					autocomplete="off"
					value={demoValues[demoInput.id] ?? ''}
					oninput={(event) => handleDemoInput(demoInput.id, event)}
					class="min-h-11 flex-1 rounded-lg border border-neutral-300 bg-white dark:bg-pine-800 dark:text-neutral-100 px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
				/>
			</div>
		{/each}
	</div>
{/if}

<div class="mt-4"><AiExplainPanel trackTitle={trackId} lessonTitle={lesson.title} stepType="edit" contextText={aiContext} storageKey={'ai:' + trackId + ':' + lesson.id + ':' + stepIndex} disabledReason={examMode ? 'AI help is not available during an exam.' : undefined} /></div>

<ShowAnswerGate visible={showAnswerAvailable && !examMode && !revealed} onShowAnswer={revealAnswer} />

{#if revealed}
	<div class="mt-3">
		<p class="mb-2 text-sm font-medium">Solution</p>
		{#if legacySolution !== undefined}
			<CodeBlock code={legacySolution} lang={step.lang} />
		{:else}
			{#each solutionEntries as [path, text]}
				<p class="mt-2 mb-1 font-mono text-sm">{path}</p>
				<CodeBlock code={text} lang={step.lang} />
			{/each}
		{/if}
	</div>
{/if}

<div class="sticky bottom-[var(--player-footer-h,0px)] z-10 -mx-4 mt-4 flex flex-wrap gap-2 border-t border-neutral-200 bg-paper px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 dark:border-pine-800 dark:bg-pine-900 sm:-mx-5 md:static md:mx-0 md:border-t-0 md:bg-transparent md:px-0 md:pb-0 md:pt-0 md:dark:bg-transparent">
	<button
		type="button"
		onclick={resetStarter}
		class="rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 min-h-11 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
	>Reset starter</button>
	{#if !noRunner}<div class="flex flex-col items-start gap-1">
		<button
			type="button"
			disabled={busy || !runnable}
			aria-describedby={!runnable || step.demo ? 'edit-run-hint' : undefined}
			onclick={() => void execute(runProfileName)}
			class="rounded-lg bg-neutral-900 px-4 py-2 min-h-11 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
		>{busy ? 'Running…' : 'Run'}</button>
		{#if !runnable || step.demo}<p id="edit-run-hint" class="max-w-xs text-xs text-neutral-600 dark:text-neutral-400">{step.demo ? 'Run uses your test values above.' : 'No main function to run in this lesson. Check runs the tests for this code.'}</p>{/if}
	</div>
	<button
		type="button"
		data-primary-action="check"
		disabled={busy}
		onclick={() => void doCheck()}
		class="rounded-lg bg-emerald-700 px-4 py-2 min-h-11 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
	>{busy ? 'Checking…' : 'Check'}</button>{/if}
	<button
		type="button"
		onclick={downloadFolder}
		class="rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 min-h-11 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
	>Download exercise folder</button>
	{#if !skipped && !examMode}
		<button
			type="button"
			onclick={onSkip}
			class="rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 min-h-11 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
		>Skip task</button>
	{/if}
</div>

{#if !examMode}
<details open={attested} class="group mt-5 rounded-lg border border-neutral-200 dark:border-pine-800 p-3">
	<summary class="min-h-11 cursor-pointer text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">
		Manual mode <span aria-hidden="true" class="ml-1 inline-block transition-transform group-open:rotate-90">›</span>
		{#if attested}<span class="ml-2 rounded-full bg-sky-700 px-2 py-0.5 text-xs font-bold text-white">Attested</span>{/if}
		<span class="mt-1 block text-xs font-normal text-neutral-600 dark:text-neutral-400">Download the exercise folder, run its check locally, then paste the result here.</span>
	</summary>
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
		aria-describedby={paste.trim().length === 0 ? 'edit-attested-hint' : undefined}
		onclick={submitAttested}
		class="mt-2 rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-3 py-2 min-h-11 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
	>Submit as learner-attested</button>
	{#if paste.trim().length === 0}<p id="edit-attested-hint" class="mt-2 text-xs text-neutral-600 dark:text-neutral-400">Paste your local test output or final code first.</p>{/if}
</details>
{/if}

<CompanionPairing forceOpen={companionForceOpen} />

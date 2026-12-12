<script lang="ts">
	import { tick, untrack } from 'svelte';
	import SayText from './SayText.svelte';
	import type { RunStep } from '../../content/types';
	import { runCode } from '../../remote/index';
	import { encodeRunnerCode, runProfileForLang, tryCompanionRun } from '../../runner/clientRun';
	import type { RunResult } from '../../runner/profiles';
	import CodeBlock from './CodeBlock.svelte';
	import OutputPanel from './OutputPanel.svelte';
	import CompanionPairing from './CompanionPairing.svelte';
	let {
		step,
		initialArgv,
		initialStdin,
		onArgvChange,
		onStdinChange
	}: {
		step: RunStep;
		// Persisted learner edits (Player-owned). When present they seed the
		// inputs; otherwise the authored step defaults apply.
		initialArgv?: string[];
		initialStdin?: string;
		onArgvChange?: (argv: string[]) => void;
		onStdinChange?: (stdin: string) => void;
	} = $props();
	const profile = $derived(runProfileForLang(step.lang));
	let busy = $state(false);
	let result = $state<RunResult | undefined>(undefined);
	let via = $state<string | undefined>(undefined);
	const noRunner = $derived(profile === null);
	// argv/stdin inputs (project-scale lessons): authored defaults, editable.
	// Shown only when the step authors them, so plain run steps render unchanged.
	const hasRunInputs = $derived(step.argv !== undefined || step.stdin !== undefined);
	// JSON.stringify preserves arguments containing spaces; a space-join would lose them.
	let argvText = $state(
		untrack(() =>
			initialArgv !== undefined
				? JSON.stringify(initialArgv)
				: step.argv !== undefined
					? JSON.stringify(step.argv)
					: ''
		)
	);
	let stdinText = $state(untrack(() => initialStdin ?? step.stdin ?? ''));
	function parseArgvInput(text: string): string[] | null {
		const trimmed = text.trim();
		if (trimmed === '') return [];
		if (trimmed.startsWith('[')) {
			try {
				const value: unknown = JSON.parse(trimmed);
				if (Array.isArray(value) && value.every((a) => typeof a === 'string')) return value as string[];
			} catch { /* fall through to the error below */ }
			return null;
		}
		return trimmed.split(/\s+/);
	}
	// Report edits to Player for persistence. Only values inside the runner
	// caps are reported; invalid or oversized in-progress text stays local and
	// execute() below still explains the problem when Run is pressed.
	function handleArgvInput() {
		const parsed = parseArgvInput(argvText);
		if (parsed !== null && parsed.length <= 8 && parsed.every((a) => a.length <= 4096)) {
			onArgvChange?.(parsed);
		}
	}
	function handleStdinInput() {
		if (stdinText.length <= 10 * 1024) onStdinChange?.(stdinText);
	}
	async function execute() {
		if (!profile) return;
		busy = true;
		result = undefined;
		via = undefined;
		const argv = parseArgvInput(argvText);
		if (argv === null) {
			result = { kind: 'skipped', reason: 'Arguments input is not valid: use plain space-separated words or a JSON array of strings.' };
			via = 'Not run';
			busy = false;
			return;
		}
		if (argv.length > 8) {
			result = { kind: 'skipped', reason: 'At most 8 arguments are allowed.' };
			via = 'Not run';
			busy = false;
			return;
		}
		if (stdinText.length > 10 * 1024) {
			result = { kind: 'skipped', reason: 'Standard input must be at most 10 KB.' };
			via = 'Not run';
			busy = false;
			return;
		}
		try {
			const companion = await tryCompanionRun(profile, step.code, undefined, hasRunInputs ? { argv, stdin: stdinText } : undefined);
			if (companion) {
				result = companion;
				via = 'Ran via companion (127.0.0.1)';
				return;
			}
			runCode.fields.profile.set(profile);
			runCode.fields.code.set(encodeRunnerCode(step.code));
			runCode.fields.testFiles.set('{}');
			runCode.fields.files.set('{}');
			runCode.fields.argv.set(JSON.stringify(argv));
			runCode.fields.stdin.set(JSON.stringify(stdinText));
			await tick();
			try {
				await runCode.submit();
			} catch (err) {
				result = { kind: 'skipped', reason: 'Runner error: ' + (err instanceof Error ? err.message : String(err)) };
				via = 'Runner unavailable';
				return;
			}
			const remoteResult = runCode.result;
			if (remoteResult) {
				result = remoteResult;
				via = 'Ran via app server';
			} else {
				result = { kind: 'skipped', reason: 'The app server runner did not return a result. Start the dev server locally, pair the companion, or continue without running.' };
				via = 'Runner unavailable';
			}
		} finally {
			busy = false;
		}
	}
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<div class="mb-4"><CodeBlock code={step.code} lang={step.lang} highlightedCode={step.highlightedCode} /></div>
{#if noRunner}
	<div class="mb-3"><OutputPanel title="Output" result={{ kind: 'skipped', reason: 'No runner for this language yet. This step shows the verified output only; predict, fill, and quiz steps still work.' }} /></div>
{:else}
<form {...runCode} class="hidden" aria-hidden="true">
	<input {...runCode.fields.profile.as('text', 'go-run')} />
	<input {...runCode.fields.code.as('text', '')} />
	<input {...runCode.fields.testFiles.as('text', '{}')} />
	<input {...runCode.fields.files.as('text', '{}')} />
	<input {...runCode.fields.argv.as('text', '[]')} />
	<input {...runCode.fields.stdin.as('text', '')} />
</form>
{#if hasRunInputs}
	<div class="mb-3 grid gap-2">
		<label class="grid gap-1 text-sm font-medium">Arguments
			<span class="text-xs font-normal text-neutral-600 dark:text-neutral-400">Space-separated words, or a JSON array of strings (for example ["--flag", "a b"]).</span>
			<input
				bind:value={argvText}
				oninput={handleArgvInput}
				disabled={busy}
			type="text"
			placeholder="space-separated words, or a JSON array"
			aria-label="Program arguments"
			class="min-h-11 rounded-lg border border-neutral-300 bg-white p-2 font-mono text-sm dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
			/>
		</label>
		<label class="grid gap-1 text-sm font-medium">Standard input
			<textarea
				bind:value={stdinText}
				oninput={handleStdinInput}
				disabled={busy}
			rows={3}
			aria-label="Standard input"
			class="rounded-lg border border-neutral-300 bg-white p-2 font-mono text-sm whitespace-pre-wrap dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
			></textarea>
		</label>
	</div>
{/if}
<div class="mb-3">
	<button
		type="button"
		data-primary-action="run"
		disabled={busy}
		onclick={() => void execute()}
		class="rounded-lg bg-neutral-900 px-4 py-2 min-h-11 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
	>{busy ? 'Running…' : 'Run'}</button>
</div>
{/if}
<p class="sr-only" aria-live="polite">{busy ? 'Running. Please wait.' : ''}</p>
<OutputPanel title={result ? 'Output' : 'Expected output'} output={step.expectedOutput} note={result ? undefined : step.note} {result} {via} onRetry={() => void execute()} />
{#if !noRunner}<CompanionPairing />{/if}

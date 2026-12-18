<script lang="ts">
	import { tick, untrack } from 'svelte';
import { Button } from '#lib/components/ui/button/index.js';
import { Input } from '#lib/components/ui/input/index.js';
import { Label } from '#lib/components/ui/label/index.js';
import { Textarea } from '#lib/components/ui/textarea/index.js';
	import SayText from './SayText.svelte';
	import type { RunStep } from '#lib/content/types';
	import { runCode } from '#lib/remote/index';
	import { encodeRunnerCode, getCompanionToken, runProfileForLang, runSnippet } from '#lib/runner/clientRun';
	import type { RunResult } from '#lib/runner/profiles';
	import { buildFixPrompt } from '#lib/content/fixprompt';
	import CodeBlock from './CodeBlock.svelte';
	import OutputPanel from './OutputPanel.svelte';
	import DocsLine from './DocsLine.svelte';
	import CompanionPairing from './CompanionPairing.svelte';
	import AiExplainPanel from './AiExplainPanel.svelte';
	import { extractStepContext } from '#lib/ai/explain';
	let {
		step,
		initialArgv,
		initialStdin,
		onArgvChange,
		onStdinChange,
		sources = [],
		aiStorageKey,
		trackTitle,
		lessonTitle,
		examMode = false
	}: {
		step: RunStep;
		// Persisted learner edits (Player-owned). When present they seed the
		// inputs; otherwise the authored step defaults apply.
		initialArgv?: string[];
		initialStdin?: string;
		onArgvChange?: (argv: string[]) => void;
		onStdinChange?: (stdin: string) => void;
		sources?: string[];
		aiStorageKey: string;
		trackTitle: string;
		lessonTitle: string;
		examMode?: boolean;
	} = $props();
	const profile = $derived(runProfileForLang(step.lang));
	let busy = $state(false);
	let result = $state<RunResult | undefined>(undefined);
	let via = $state<string | undefined>(undefined);
	// Run steps carry no lesson title/track (Player passes only the step),
	// so the prompt names the language from the step itself.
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
			title: 'Stepwise ' + step.lang + ' run step',
			trackId: step.lang,
			stepType: 'run',
			code: step.code,
			errorText
		});
	});
	const noRunner = $derived(profile === null);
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
	const aiContext = $derived.by(() => {
		let context = extractStepContext(step);
		if (argvText.trim().length > 0) context += '\n\nCurrent arguments:\n' + argvText;
		if (stdinText.length > 0) context += '\n\nCurrent standard input:\n' + stdinText;
		return context;
	});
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
			const outcome = await runSnippet({
				profile,
				code: step.code,
				...(hasRunInputs ? { argv, stdin: stdinText } : {}),
				submitToServer: async () => {
					runCode.fields.profile.set(profile);
					runCode.fields.code.set(encodeRunnerCode(step.code));
					runCode.fields.testFiles.set('{}');
					runCode.fields.files.set('{}');
					runCode.fields.argv.set(JSON.stringify(argv));
					runCode.fields.stdin.set(JSON.stringify(stdinText));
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
		<Label class="grid gap-1 text-sm font-medium leading-normal">Arguments
			<span class="text-xs font-normal text-neutral-600 dark:text-neutral-400">Space-separated words, or a JSON array of strings (for example ["--flag", "a b"]).</span>
			<Input
			id="run-arguments"
			bind:value={argvText}
			oninput={handleArgvInput}
			disabled={busy}
			type="text"
			autocapitalize="off"
			autocorrect="off"
			autocomplete="off"
			placeholder="space-separated words, or a JSON array"
			aria-label="Program arguments"
			class="min-h-11 w-full rounded-md border border-neutral-300 bg-white p-2 font-mono text-sm dark:border-input dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
		/>
		</Label>
		<Label class="grid gap-1 text-sm font-medium leading-normal">Standard input
			<Textarea
			bind:value={stdinText}
			oninput={handleStdinInput}
			disabled={busy}
			rows={3}
			autocapitalize="off"
			autocorrect="off"
			autocomplete="off"
			aria-label="Standard input"
			class="field-sizing-fixed rounded-md border border-neutral-300 bg-white p-2 font-mono text-sm whitespace-pre-wrap dark:border-input dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
		></Textarea>
		</Label>
	</div>
{/if}
<div class="mb-3">
	<Button variant="default"
		type="button"
		data-primary-action="run"
		disabled={busy}
		onclick={() => void execute()}
		class="rounded-md bg-neutral-900 px-4 py-2 min-h-11 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 hover:bg-neutral-900 dark:hover:bg-neutral-100"
	>{busy ? 'Running…' : 'Run'}</Button>
</div>
{/if}
<p class="sr-only" aria-live="polite">{busy ? 'Running. Please wait.' : ''}</p>
<OutputPanel title={result ? 'Output' : 'Expected output'} output={step.expectedOutput} note={result ? undefined : step.note} {result} {via} {fixPrompt} pairingBelow onRetry={() => void execute()} />
{#if !examMode}
	<div class="mt-4"><AiExplainPanel trackTitle={trackTitle} lessonTitle={lessonTitle} stepType="run" contextText={aiContext} storageKey={aiStorageKey} /></div>
{/if}
{#if !noRunner}<CompanionPairing forceOpen={companionForceOpen} />{/if}

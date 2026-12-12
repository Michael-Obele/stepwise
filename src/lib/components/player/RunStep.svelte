<script lang="ts">
	import { tick } from 'svelte';
	import SayText from './SayText.svelte';
	import type { RunStep } from '../../content/types';
	import { runCode } from '../../remote/index';
	import { encodeRunnerCode, runProfileForLang, tryCompanionRun } from '../../runner/clientRun';
	import type { RunResult } from '../../runner/profiles';
	import CodeBlock from './CodeBlock.svelte';
	import OutputPanel from './OutputPanel.svelte';
	import CompanionPairing from './CompanionPairing.svelte';
	let { step }: { step: RunStep } = $props();
	const profile = $derived(runProfileForLang(step.lang));
	let busy = $state(false);
	let result = $state<RunResult | undefined>(undefined);
	let via = $state<string | undefined>(undefined);
	const noRunner = $derived(profile === null);
	async function execute() {
		if (!profile) return;
		busy = true;
		result = undefined;
		via = undefined;
		try {
			const companion = await tryCompanionRun(profile, step.code);
			if (companion) {
				result = companion;
				via = 'Ran via companion (127.0.0.1)';
				return;
			}
			runCode.fields.profile.set(profile);
			runCode.fields.code.set(encodeRunnerCode(step.code));
			runCode.fields.testFiles.set('{}');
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
<div class="mb-4"><CodeBlock code={step.code} lang={step.lang} /></div>
{#if noRunner}
	<div class="mb-3"><OutputPanel title="Output" result={{ kind: 'skipped', reason: 'No runner for this language yet. This step shows the verified output only; predict, fill, and quiz steps still work.' }} /></div>
{:else}
<form {...runCode} class="hidden" aria-hidden="true">
	<input {...runCode.fields.profile.as('text', 'go-run')} />
	<input {...runCode.fields.code.as('text', '')} />
	<input {...runCode.fields.testFiles.as('text', '{}')} />
</form>
<div class="mb-3">
	<button
		type="button"
		data-primary-action="run"
		disabled={busy}
		onclick={() => void execute()}
		class="rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
	>{busy ? 'Running…' : 'Run'}</button>
</div>
{/if}
<OutputPanel title={result ? 'Output' : 'Expected output'} output={step.expectedOutput} note={result ? undefined : step.note} {result} {via} onRetry={() => void execute()} />
{#if !noRunner}<CompanionPairing />{/if}

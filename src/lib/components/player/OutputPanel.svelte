<script lang="ts">
	import type { RunResult } from '#lib/runner/profiles';
import { Button } from '#lib/components/ui/button/index.js';
	import { extractRustErrorCodes } from '#lib/runner/errorcodes';
	import { toast } from 'svelte-sonner';
	import SayText from './SayText.svelte';
	let {
		title = 'Output',
		output,
		note,
		result,
		via,
		trackId,
		onRetry,
		fixPrompt,
		pairingBelow = false
	}: {
		title?: string;
		output?: string;
		note?: string;
		result?: RunResult;
		via?: string;
		trackId?: string;
		onRetry?: () => void;
		fixPrompt?: string;
		pairingBelow?: boolean;
	} = $props();

	const ms = $derived(result && (result.kind === 'ran' || result.kind === 'tests-passed' || result.kind === 'tests-failed') ? result.ms : undefined);
	const hasStderr = $derived(result?.kind === 'ran' && result.stderr.trim().length > 0);
	const TOOL_NAMES: Record<string, string> = { go: 'Go', dart: 'Dart', rust: 'Rust', python: 'Python' };
	const toolName = $derived.by(() => {
		if (result?.kind !== 'tool-missing') return '';
		const key = result.profile.replace(/-(run|test)$/, '').toLowerCase();
		return TOOL_NAMES[key] ?? (key ? key.charAt(0).toUpperCase() + key.slice(1) : result.profile);
	});
	const effectiveTrack = $derived.by(() => (trackId ?? (result?.kind === 'tool-missing' ? result.profile : '')).replace(/-(run|test)$/, ''));
	// Stderr classification for a ran step: error-shaped text (an "error[..]" or
	// "error:.." marker, or a line starting with "error") gets the error
	// treatment; warning-only text (contains "warning", no error shape) gets
	// the amber Warnings heading and no "Your code has an error" line. Mixed
	// error+warning stderr is error-shaped, so warnings ride along under it.
	const stderrIsErrorShaped = $derived.by(() => {
		if (result?.kind !== 'ran') return false;
		return /error(\[|:)/i.test(result.stderr) || result.stderr.split('\n').some((line) => line.trimStart().toLowerCase().startsWith('error'));
	});
	const stderrIsWarningOnly = $derived.by(() => {
		if (result?.kind !== 'ran' || !hasStderr || stderrIsErrorShaped) return false;
		return /warning/i.test(result.stderr);
	});
	const ranErrorLine = $derived.by(() => {
		if (result?.kind !== 'ran' || stderrIsWarningOnly || !/error/i.test(result.stderr)) return '';
		return result.stdout.length === 0
			? 'Your code has an error. The message below says where.'
			: 'Your code printed something, then stopped with an error. Details below.';
	});
	const tone = $derived.by(() => {
		if (!result) return 'neutral';
		if (result.kind === 'tests-passed') return 'passed';
		if (result.kind === 'tests-failed') return 'failed';
		// Ran stderr: warning-only keeps the amber warning tone; any other
		// stderr is error-shaped treatment (red failed tone).
		if (result.kind === 'ran' && hasStderr) return stderrIsWarningOnly ? 'warning' : 'failed';
		if (result.kind === 'tool-missing' || result.kind === 'skipped' || result.kind === 'timeout') return 'warning';
		return 'neutral';
	});
	const sectionToneClass = $derived(
		tone === 'passed'
			? 'border-emerald-400 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-950'
			: tone === 'failed'
				? 'border-red-400 bg-red-50 dark:border-red-800 dark:bg-red-950'
				: tone === 'warning'
					? 'border-amber-400 bg-amber-50 dark:border-amber-700 dark:bg-amber-950'
					: 'border-neutral-200 dark:border-pine-800 bg-neutral-100 dark:bg-pine-800'
	);
	const stderrFirstLine = $derived.by(() => {
		if (result?.kind !== 'ran') return '';
		return result.stderr.replace(/^\n+/, '').split('\n')[0] ?? '';
	});
	const stderrRest = $derived.by(() => {
		if (result?.kind !== 'ran') return '';
		return result.stderr.replace(/^\n+/, '').split('\n').slice(1).join('\n');
	});
	const errorCodes = $derived.by(() => {
		if (!result) return [];
		// E-code chips belong to error-shaped runs only; a warning-only run
		// shows no compiler-explanation chips.
		if (result.kind === 'ran') return stderrIsWarningOnly ? [] : extractRustErrorCodes(result.stderr + '\n' + result.stdout);
		if (result.kind === 'tests-failed') return extractRustErrorCodes(result.detail);
		return [];
	});
	// Fix prompt button only on failure-ish results with error text: a
	// tests-failed check, or a ran step whose stderr carries the error.
	const showFixPrompt = $derived(
		!!fixPrompt &&
			!!result &&
			(result.kind === 'tests-failed' || (result.kind === 'ran' && result.stderr.trim().length > 0))
	);
	async function copyFixPrompt() {
		if (!fixPrompt) return;
		try {
			await navigator.clipboard.writeText(fixPrompt);
			toast.success('Fix prompt copied. Paste it into your AI chat.');
		} catch {
			toast.error('Copy failed. Select the output text and copy it by hand.');
		}
	}
</script>

{#snippet retryButton()}
	{#if onRetry}
		<Button variant="outline" type="button" onclick={onRetry} class="mt-3 inline-flex min-h-11 items-center rounded-md border border-neutral-300 bg-white px-4 py-2 font-medium dark:border-input dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">Retry</Button>
	{/if}
{/snippet}

<section aria-label={title} class="min-w-0 rounded-xl border p-4 {sectionToneClass}">
	<p class="mb-1 text-xs font-semibold tracking-wide text-neutral-600 dark:text-neutral-400 uppercase">{title}</p>
	<div aria-live="polite" aria-atomic="true">
		{#if result}
			{#if result.kind === 'ran'}
				{#if ranErrorLine}<p class="text-sm font-bold text-neutral-900 dark:text-neutral-100">{ranErrorLine}</p>{/if}
				<p class="mt-1 text-xs font-bold tracking-wide text-neutral-800 dark:text-neutral-100 uppercase">What your code printed</p>
				<pre class="mt-1 overflow-x-auto font-mono text-sm break-words whitespace-pre-wrap">{result.stdout.length > 0 ? result.stdout : '(no stdout)'}</pre>
				{#if result.stderr.trim().length > 0}
					<p class="mt-3 text-xs font-bold tracking-wide text-neutral-800 dark:text-neutral-100 uppercase">{stderrIsWarningOnly ? 'Warnings' : 'Error output'}</p>
					<p class="mt-1 font-mono text-sm font-semibold break-words whitespace-pre-wrap">{stderrFirstLine}</p>
					{#if stderrRest.trim().length > 0}<pre class="mt-1 overflow-x-auto font-mono text-sm break-words whitespace-pre-wrap">{stderrRest}</pre>{/if}
				{/if}
			{:else if result.kind === 'tests-passed'}
				<p class="text-sm font-bold text-neutral-900 dark:text-neutral-100">Tests passed.</p>
				{#if result.detail.trim().length > 0}<pre class="mt-2 overflow-x-auto font-mono text-xs break-words whitespace-pre-wrap">{result.detail}</pre>{/if}
			{:else if result.kind === 'tests-failed'}
				<p class="text-sm font-bold text-neutral-900 dark:text-neutral-100">Your code did not pass the tests yet. The message below is the test output.</p>
				<pre class="mt-2 overflow-x-auto font-mono text-xs break-words whitespace-pre-wrap">{result.detail}</pre>
				{@render retryButton()}
			{:else if result.kind === 'timeout'}
				<p class="text-sm font-bold text-neutral-900 dark:text-neutral-100">Timed out after {result.limitSeconds} seconds. No partial output is shown. Try running it again. If it keeps timing out, the code may be waiting for input or stuck in a loop.</p>
				{@render retryButton()}
			{:else if result.kind === 'tool-missing'}
				{#if result.installUrl}
					<p class="text-sm text-neutral-900 dark:text-neutral-100"><span class="font-bold">{toolName} is not installed on this computer yet.</span> Install it, then run again. Predict, fill, and quiz steps still work.</p>
					<p class="mt-1 text-sm"><a class="underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none" href={result.installUrl} target="_blank" rel="noreferrer">Install instructions</a></p>
				{:else}
					<p class="text-sm text-neutral-900 dark:text-neutral-100"><span class="font-bold">No runner for this language yet.</span> Profile {result.profile} has no runner in this app, so this code step cannot run here. Reading, predict, fill, and quiz steps still work.</p>
					{#if effectiveTrack}<p class="mt-1 text-sm"><a href={'/' + effectiveTrack + '#install-and-runner-setup'} class="font-medium text-emerald-800 underline underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Install and runner setup for this track</a></p>{/if}
				{/if}
				{#if pairingBelow}<p class="mt-1 text-sm text-neutral-900 dark:text-neutral-100">Pair the companion below to run code here.</p>{/if}
				{@render retryButton()}
			{:else}
				<p class="text-sm text-neutral-900 dark:text-neutral-100"><span class="font-bold">Not run.</span> {result.reason}</p>
				{#if result.kind === 'skipped' && result.reason.includes('No runner for this language yet') && trackId}<p class="mt-1 text-sm"><a href={'/' + trackId + '#install-and-runner-setup'} class="font-medium text-emerald-800 underline underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Install and runner setup for this track</a></p>{/if}
				{#if pairingBelow}<p class="mt-1 text-sm text-neutral-900 dark:text-neutral-100">Pair the companion below to run code here.</p>{/if}
				{@render retryButton()}
			{/if}
		{/if}
	</div>
	{#if !result}
		<pre class="overflow-x-auto font-mono text-sm break-words whitespace-pre-wrap">{output ?? ''}</pre>
	{/if}
	{#if errorCodes.length > 0}
		<div class="mt-3 flex flex-wrap items-center gap-1 text-sm">
			<span class="font-medium text-neutral-800 dark:text-neutral-100">Read the compiler explanation:</span>
			{#each errorCodes as code}
				<Button href={'https://doc.rust-lang.org/error-codes/' + code + '.html'} target="_blank" rel="noreferrer" variant="outline" class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 dark:border-input bg-white dark:bg-pine-800 dark:text-neutral-100 px-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">{code}</Button>
			{/each}
		</div>
	{/if}
	{#if showFixPrompt}
		<div class="mt-3">
			<Button variant="outline" type="button" onclick={() => void copyFixPrompt()} class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 dark:border-input bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">Copy fix prompt for AI</Button>
		</div>
	{/if}
	{#if note}<SayText text={note} class="mt-2 text-xs text-neutral-600 dark:text-neutral-400" />{/if}
	{#if via || ms !== undefined}
		<p class="mt-2 text-xs text-neutral-500 dark:text-neutral-400">{#if via}{via}{/if}{#if via && ms !== undefined} · {/if}{#if ms !== undefined}{ms} ms{/if}</p>
	{/if}
</section>

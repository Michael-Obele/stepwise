<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import {
		buildExplainMessages,
		fetchExplain,
		loadAiConfig,
		loadAiKey,
		validateBaseUrl,
		type AiConfig
	} from '../../ai/explain';
	import { toast } from 'svelte-sonner';
	import MarkdownText from './MarkdownText.svelte';

	let { trackTitle, lessonTitle, stepType, contextText, disabledReason = undefined }: {
		trackTitle: string;
		lessonTitle: string;
		stepType: string;
		contextText: string;
		disabledReason?: string;
	} = $props();

	let question = $state('');
	let answer = $state('');
	let error = $state('');
	let asking = $state(false);
	let config = $state<AiConfig | null>(null);
	let savedKey = $state('');

	onMount(() => {
		config = loadAiConfig();
		savedKey = loadAiKey();
	});

	const hasKey = $derived(savedKey.trim().length > 0);
	const hasModel = $derived(Boolean(config && config.model.trim().length > 0));
	const baseUrlValid = $derived.by(() => {
		if (!config) return false;
		try {
			validateBaseUrl(config.baseUrl);
			return true;
		} catch {
			return false;
		}
	});
	const ready = $derived(Boolean(config && hasKey && hasModel && baseUrlValid));

	let controller: AbortController | undefined;
	let requestSeq = 0;

	onDestroy(() => {
		requestSeq++;
		controller?.abort();
	});

	async function ask(): Promise<void> {
		if (!config || !ready) return;
		controller?.abort();
		const myController = new AbortController();
		controller = myController;
		const mySeq = ++requestSeq;
		const toastId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : 'ai-ask-' + mySeq;
		toast.loading('Asking your AI...', { id: toastId });
		asking = true;
		error = '';
		answer = '';
		const timer = setTimeout(() => myController.abort(), 60000);
		try {
			const messages = buildExplainMessages({
				trackTitle,
				lessonTitle,
				stepType,
				contextText,
				question,
				instructions: config.instructions
			});
			const text = await fetchExplain({
				config,
				key: savedKey,
				messages,
				signal: myController.signal
			});
			if (mySeq !== requestSeq) return;
			answer = text;
		} catch (err) {
			if (mySeq !== requestSeq) return;
			if (err instanceof Error && err.name === 'AbortError') {
				error = 'The AI request timed out after 60 seconds. Try again.';
			} else {
				error = err instanceof Error ? err.message : 'The AI request failed. Try again.';
			}
			toast.dismiss(toastId);
			toast.error(error);
		} finally {
			clearTimeout(timer);
			toast.dismiss(toastId);
			if (mySeq === requestSeq) asking = false;
		}
	}
</script>

<details class="rounded-lg border border-neutral-200 dark:border-pine-800 p-3">
	<summary class="inline-flex min-h-11 cursor-pointer items-center font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">Explain with AI</summary>

	{#if disabledReason}
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">{disabledReason}</p>
	{:else if !ready}
		{#if !hasKey}
			<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Add your AI address and key once on the dashboard.</p>
		{:else if !hasModel}
			<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Add your model name on the dashboard.</p>
		{:else}
			<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Add your AI address and key once on the dashboard.</p>
		{/if}
		<a
			href="/dashboard#ai-settings"
			class="mt-3 inline-flex min-h-11 items-center rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
		>Go to dashboard AI settings</a>
	{:else}
		<div class="mt-2">
			<label for="ai-explain-question" class="text-sm font-medium text-neutral-700 dark:text-neutral-300">Your question (optional)</label>
			<textarea
				id="ai-explain-question"
				bind:value={question}
				rows={2}
				class="mt-1 w-full rounded-lg border border-neutral-300 bg-white p-2 text-sm whitespace-pre-wrap dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
			></textarea>
		</div>
		<button
			type="button"
			disabled={asking}
			onclick={() => void ask()}
			class="mt-3 inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
		>{asking ? 'Asking your AI...' : 'Ask AI'}</button>
		<p class="mt-2 text-xs text-neutral-500 dark:text-neutral-400">Sent to the AI address you saved. Your key never leaves this browser except to that address.</p>

		{#if error}
			<p class="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100" role="alert">{error}</p>
		{/if}
		{#if answer}
			<div aria-live="polite" class="mt-3 rounded-lg bg-neutral-50 p-3 text-sm leading-relaxed dark:bg-pine-950 dark:text-neutral-100"><MarkdownText text={answer} /></div>
		{/if}
	{/if}
</details>
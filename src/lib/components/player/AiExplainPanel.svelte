<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import {
		AI_ANSWER_Q_CAP,
		buildExplainMessages,
		fetchExplain,
		loadAiConfig,
		loadAiKey,
		validateAiAnswerRecord,
		validateBaseUrl,
		type AiConfig
	} from '../../ai/explain';
	import { deleteSettingValue, getSettingValue, putSettingValue } from '../../progress/store';
	import { toast } from 'svelte-sonner';
	import MarkdownText from './MarkdownText.svelte';

	let { trackTitle, lessonTitle, stepType, contextText, storageKey, disabledReason = undefined }: {
		trackTitle: string;
		lessonTitle: string;
		stepType: string;
		contextText: string;
		storageKey: string;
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
		// Restore this step's saved answer (if any). When the panel is
		// suppressed (exam via EditStep's disabledReason), no load or write
		// runs: the ask path is unreachable there by construction, and this
		// guard keeps persistence entirely out of that branch. In Player's
		// exam/probe lessons the panel is not mounted at all.
		if (disabledReason) return;
		const keyAtMount = storageKey;
		void getSettingValue<unknown>(keyAtMount)
			.then((raw) => {
				const valid = validateAiAnswerRecord(raw);
				if (!valid) return;
				// Guards: same key as at mount, no newer answer, no ask in
				// flight, and the question field untouched (typing wins).
				if (keyAtMount !== storageKey || answer || asking) return;
				if (!question) question = valid.q;
				answer = valid.a;
			})
			.catch(() => {
				// Storage unavailable: the panel simply starts empty.
			});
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
		if (!config || !ready || disabledReason) return;
		const questionAtAsk = question;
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
			// Persist only a successful, non-stale answer. Errors, aborts and
			// superseded requests return or throw above before this point.
			void putSettingValue(storageKey, {
				q: questionAtAsk.slice(0, AI_ANSWER_Q_CAP),
				a: text,
				at: Date.now()
			}).catch(() => {
				// Storage unavailable: the answer still shows for this visit.
			});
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

	function handleQuestionKeydown(event: KeyboardEvent): void {
		if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
			event.preventDefault();
			if (asking) return;
			void ask();
		}
	}

	function clearSavedAnswer(): void {
		if (disabledReason || asking) return;
		requestSeq++;
		void deleteSettingValue(storageKey).catch(() => {
			// Storage unavailable: local state still clears below.
		});
		question = '';
		answer = '';
		error = '';
	}
</script>

<details class="group rounded-lg border border-neutral-200 dark:border-pine-800 p-3">
	<summary class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-neutral-300 px-4 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Explain with AI <span aria-hidden="true" class="inline-block transition-transform group-open:rotate-90">›</span></summary>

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
				onkeydown={handleQuestionKeydown}
				rows={2}
				class="mt-1 w-full rounded-lg border border-neutral-300 bg-white p-2 text-sm whitespace-pre-wrap dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
			></textarea>
			<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Ctrl+Enter to send.</p>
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
			<button
				type="button"
				onclick={clearSavedAnswer}
				class="mt-1 inline-flex min-h-11 items-center text-sm text-neutral-600 underline dark:text-neutral-400 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
			>Clear saved answer</button>
		{/if}
	{/if}
</details>
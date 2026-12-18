<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import {
		AI_ANSWER_Q_CAP,
		AI_THREAD_MAX_MESSAGES,
		buildExplainMessages,
		fetchExplainTurn,
		legacyRecordToThread,
		loadAiConfig,
		loadAiKey,
		validateAiAnswerRecord,
		validateAiThreadRecord,
		validateBaseUrl,
		type AiConfig,
		type AiThreadMessage
	} from '#lib/ai/explain';
	import { deleteSettingValue, getSettingValue, putSettingValue } from '#lib/progress/store';
	import { toast } from 'svelte-sonner';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import MarkdownText from './MarkdownText.svelte';
	import * as Accordion from '#lib/components/ui/accordion/index.js';
	import * as Trace from '#lib/components/ui/trace/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';

	const DEFAULT_QUESTION = 'Explain this step in plain words for a beginner.';

	interface Exchange {
		user?: AiThreadMessage;
		assistant?: AiThreadMessage;
	}

	let { trackTitle, lessonTitle, stepType, contextText, storageKey, disabledReason = undefined }: {
		trackTitle: string;
		lessonTitle: string;
		stepType: string;
		contextText: string;
		storageKey: string;
		disabledReason?: string;
	} = $props();

	let question = $state('');
	let thread = $state<AiThreadMessage[]>([]);
	let error = $state('');
	let asking = $state(false);
	let config = $state<AiConfig | null>(null);
	let savedKey = $state('');

	onMount(() => {
		config = loadAiConfig();
		savedKey = loadAiKey();
		// Restore this step's saved conversation (if any). When the panel is
		// suppressed (exam via EditStep's disabledReason), no load or write
		// runs: the ask path is unreachable there by construction, and this
		// guard keeps persistence entirely out of that branch. In Player's
		// exam lessons the panel is not mounted at all.
		if (disabledReason) return;
		const keyAtMount = storageKey;
		void getSettingValue<unknown>(keyAtMount)
			.then((raw) => {
				const threadRecord = validateAiThreadRecord(raw);
				let loaded: AiThreadMessage[] | null = threadRecord ? threadRecord.messages : null;
				if (!loaded) {
					// Legacy single-pair record: migrate in memory only. Nothing
					// is written back until the next successful ask saves v2.
					const legacy = validateAiAnswerRecord(raw);
					if (legacy) loaded = legacyRecordToThread(legacy);
				}
				if (!loaded) return;
				// Guards: same key as at mount, no newer conversation, no ask
				// in flight. A non-empty question draft is never overwritten,
				// but the thread still loads behind it (typing wins).
				if (keyAtMount !== storageKey || thread.length > 0 || asking) return;
				thread = loaded;
				if (!question) {
					const lastUser = [...loaded].reverse().find((message) => message.role === 'user');
					if (lastUser) question = lastUser.content;
				}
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

	const exchanges = $derived.by((): Exchange[] => {
		const pairs: Exchange[] = [];
		for (let i = 0; i < thread.length; i++) {
			const message = thread[i];
			if (message.role === 'user') {
				const next = thread[i + 1];
				if (next && next.role === 'assistant') {
					pairs.push({ user: message, assistant: next });
					i++;
				} else {
					// Trailing user-only exchange: should not occur persisted,
					// but render it gracefully instead of dropping it.
					pairs.push({ user: message });
				}
			} else {
				pairs.push({ assistant: message });
			}
		}
		return pairs;
	});
	const latestExchange = $derived(exchanges[exchanges.length - 1]);
	const olderExchanges = $derived(exchanges.slice(0, -1));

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
		const timer = setTimeout(() => myController.abort(), 60000);
		try {
			const messages = buildExplainMessages({
				trackTitle,
				lessonTitle,
				stepType,
				contextText,
				question: questionAtAsk,
				instructions: config.instructions,
				history: thread
			});
			const turn = await fetchExplainTurn({
				config,
				key: savedKey,
				messages,
				signal: myController.signal
			});
			if (mySeq !== requestSeq) return;
			const answerText = turn.text || turn.reasoningText || '';
			if (!answerText) {
				error = 'The AI returned an empty answer. Try again.';
				toast.dismiss(toastId);
				toast.error(error);
				return;
			}
			const now = Date.now();
			const assistantMessage: AiThreadMessage = { role: 'assistant', content: answerText, at: now };
			if (turn.text && turn.reasoningText) assistantMessage.reasoning = turn.reasoningText;
			const nextThread = [
				...thread,
				{ role: 'user', content: questionAtAsk.slice(0, AI_ANSWER_Q_CAP), at: now } as AiThreadMessage,
				assistantMessage
			].slice(-AI_THREAD_MAX_MESSAGES);
			thread = nextThread;
			// Persist only a successful, non-stale turn. Errors, aborts and
			// superseded requests return or throw above before this point.
			// Persist a plain snapshot, not the reactive array.
			void putSettingValue(storageKey, {
				v: 2,
				messages: nextThread.map((message) => ({ ...message })),
				updatedAt: now
			}).catch(() => {
				// Storage unavailable: the conversation still shows for this visit.
			});
			question = '';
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

	function clearConversation(): void {
		if (disabledReason || asking) return;
		requestSeq++;
		void deleteSettingValue(storageKey).catch(() => {
			// Storage unavailable: local state still clears below.
		});
		question = '';
		thread = [];
		error = '';
	}
</script>

<details class="group rounded-xl border border-neutral-200 dark:border-pine-800 p-3">
	<summary class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-neutral-300 px-4 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Explain with AI <ChevronRightIcon class="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" /></summary>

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
			class="mt-3 inline-flex min-h-11 items-center rounded-md bg-neutral-900 px-4 py-2 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
		>Go to dashboard AI settings</a>
	{:else}
		{#if thread.length > 0}
			{#if olderExchanges.length > 0}
				<Accordion.Root type="single" class="mt-2 w-full">
					{#each olderExchanges as exchange, i}
						<Accordion.Item value={`turn-${i}`} class="border-b border-neutral-200 last:border-b-0 dark:border-pine-800">
							<Accordion.Trigger><span class="line-clamp-1">{exchange.user?.content || DEFAULT_QUESTION}</span></Accordion.Trigger>
							<Accordion.Content>{#if exchange.assistant}<MarkdownText text={exchange.assistant.content} />{/if}</Accordion.Content>
						</Accordion.Item>
					{/each}
				</Accordion.Root>
			{/if}
			{#if latestExchange}
				<div aria-live="polite" class="mt-3 rounded-xl bg-neutral-50 p-3 text-sm leading-relaxed dark:bg-pine-950 dark:text-neutral-100">
					{#if latestExchange.user}
						<p class="mb-2 text-xs font-medium break-words text-neutral-600 dark:text-neutral-400">{latestExchange.user.content || DEFAULT_QUESTION}</p>
					{/if}
					{#if latestExchange.assistant}
						{#if latestExchange.assistant.reasoning}
							<Trace.Trace class="mt-1 mb-2">
								<Trace.TraceCollapsible>
									<Trace.TraceCollapsibleTrigger>
										<Trace.TraceLine><Trace.TraceTitle>Reasoning</Trace.TraceTitle></Trace.TraceLine>
									</Trace.TraceCollapsibleTrigger>
									<Trace.TraceCollapsibleContent>
										<pre class="text-xs whitespace-pre-wrap">{latestExchange.assistant.reasoning}</pre>
									</Trace.TraceCollapsibleContent>
								</Trace.TraceCollapsible>
							</Trace.Trace>
						{/if}
						<div class="max-h-80 overflow-y-auto"><MarkdownText text={latestExchange.assistant.content} /></div>
					{/if}
				</div>
			{/if}
		{/if}
		<div class="mt-2">
			<Label for="ai-explain-question" class="text-sm font-medium text-neutral-700 dark:text-neutral-300">{thread.length > 0 ? 'Ask a follow-up' : 'Your question (optional)'}</Label>
			<Textarea
				id="ai-explain-question"
				bind:value={question}
				onkeydown={handleQuestionKeydown}
				rows={2}
				class="mt-1 field-sizing-fixed rounded-md border-neutral-300 bg-white p-2 whitespace-pre-wrap focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
			/>
			<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Ctrl+Enter to send.</p>
		</div>
		<Button
			type="button"
			variant="default"
			disabled={asking}
			onclick={() => void ask()}
			class="mt-3 min-h-11 rounded-md bg-emerald-700 px-4 py-2 text-white hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
		>{asking ? 'Asking your AI...' : 'Ask AI'}</Button>
		<p class="mt-2 text-xs text-neutral-500 dark:text-neutral-400">Sent to the AI address you saved. Your key never leaves this browser except to that address.</p>

		{#if error}
			<p class="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100" role="alert">{error}</p>
		{/if}
		{#if thread.length > 0}
			<Button
				type="button"
				variant="ghost"
				onclick={clearConversation}
				class="mt-1 min-h-11 text-neutral-600 underline hover:bg-transparent hover:text-neutral-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-400"
			>Clear conversation</Button>
		{/if}
	{/if}
</details>
<script lang="ts">
	import { onMount } from 'svelte';
	import CodeBlock from '#lib/components/player/CodeBlock.svelte';
	import ChoiceList from '#lib/components/player/ChoiceList.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { choiceFeedback } from '#lib/components/player/feedback';
	import { DEMO_CODE } from './demoCode';
	import type { HighlightedCode } from '#lib/content/types';
	import { deleteSettingValue, getSettingValue, putSettingValue } from '#lib/progress/store';

	let { highlightedCode }: { highlightedCode?: HighlightedCode } = $props();

	const code = DEMO_CODE;

	const step = {
		choices: ['3', '4', 'lessons + 1'],
		answerIndex: 1,
		whyChosen: 'The variable lessons holds the value 3, so lessons + 1 is 4. fmt.Println prints 4.',
		whyOthers: [
			'The variable lessons holds 3, but the code adds 1 before printing.',
			'Println prints the value of the expression, not the expression text.'
		]
	};

	// The demo pick persists in the settings store (never in answers/finished,
	// so progress export counts do not change). Key: demo:predict.
	const DEMO_PREDICT_KEY = 'demo:predict';
	let picked = $state<number | undefined>(undefined);
	let checked = $state(false);
	const feedback = $derived(checked ? choiceFeedback(step, picked) : '');

	onMount(async () => {
		try {
			const saved = await getSettingValue<{ picked?: unknown; checked?: unknown }>(DEMO_PREDICT_KEY);
			if (
				saved &&
				typeof saved.picked === 'number' &&
				Number.isInteger(saved.picked) &&
				saved.picked >= 0 &&
				saved.picked < step.choices.length
			) {
				picked = saved.picked;
				checked = saved.checked === true;
			}
		} catch { /* storage unavailable: demo stays unanswered */ }
	});

	function select(i: number) {
		picked = i;
		checked = true;
		void putSettingValue(DEMO_PREDICT_KEY, { picked: i, checked: true }).catch(() => {});
	}

	function resetDemo() {
		picked = undefined;
		checked = false;
		void deleteSettingValue(DEMO_PREDICT_KEY).catch(() => {});
	}
</script>

<div class="min-w-0 rounded-xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
	<div class="min-w-0 rounded-xl bg-neutral-50 p-2.5 sm:p-5 dark:bg-pine-950">
		<p class="flex flex-wrap items-center gap-2 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">
			Try one now
			<span class="rounded-md bg-neutral-900 px-2 py-0.5 font-bold text-white dark:bg-neutral-100 dark:text-neutral-900">Go</span>
			<span class="font-medium tracking-normal text-neutral-500 normal-case dark:text-neutral-400">Lesson 1, step 2 style</span>
		</p>
		<p class="mt-3 hidden leading-relaxed sm:block">Read the code. Pick what it prints. This demo is a single predict step. A real lesson opens with a short read, then predict is the first task in almost every lesson.</p>
		<div class="mt-3 min-w-0 sm:mt-4 [&_pre]:leading-5 sm:[&_pre]:leading-6"><CodeBlock {code} lang="Go" {highlightedCode} /></div>
		<p class="mt-3 font-medium sm:mt-4">What does this print?</p>
		<div class="mt-2 sm:mt-3">
			<ChoiceList choices={step.choices} selected={picked} name="landing-demo" legend="What does this print?" {feedback} onSelect={select} />
		</div>
		{#if picked !== undefined}
			<div class="mt-1 text-right">
				<Button type="button" variant="link" size="sm" onclick={resetDemo} class="min-h-11 px-3 text-xs text-neutral-500 underline underline-offset-2 hover:text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-200">Reset demo</Button>
			</div>
		{/if}
		<p class="mt-3 hidden text-sm text-neutral-600 sm:block dark:text-neutral-400">
			No account. No setup for this one. Real lessons run your code on your machine, in the next sections below.
		</p>
	</div>
</div>
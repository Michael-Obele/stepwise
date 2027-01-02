<script lang="ts">
	import { onMount, tick } from 'svelte';
	import SayText from '#lib/components/player/SayText.svelte';
	import { deleteSettingValue, getSettingValue, putSettingValue } from '#lib/progress/store';
	import type { MapDemoData } from './mapDemo';

	let { sample }: { sample: MapDemoData } = $props();

	const DEMO_PREDICT_KEY = 'home:sample-predict';
	let picked = $state<number | undefined>(undefined);
	let radioGroup = $state<HTMLElement | null>(null);

	const lines = $derived(sample.code.split('\n'));
	const verdict = $derived(
		picked === undefined ? null : picked === sample.answerIndex ? 'correct' : 'incorrect'
	);
	const explanation = $derived.by(() => {
		if (picked === undefined) return '';
		if (picked === sample.answerIndex) return sample.whyChosen;
		let wrongSeen = -1;
		for (let i = 0; i < sample.choices.length; i++) {
			if (i === sample.answerIndex) continue;
			wrongSeen++;
			if (i === picked) return sample.whyOthers[wrongSeen] ?? '';
		}
		return '';
	});
	const lessonNumber = $derived(String(sample.lessonNumber).padStart(2, '0'));

	onMount(async () => {
		try {
			const saved = await getSettingValue<{
				trackId?: unknown;
				lessonId?: unknown;
				stepNumber?: unknown;
				picked?: unknown;
				checked?: unknown;
			}>(DEMO_PREDICT_KEY);
			if (
				saved &&
				saved.checked === true &&
				saved.trackId === sample.trackId &&
				saved.lessonId === sample.lessonId &&
				saved.stepNumber === sample.stepNumber &&
				typeof saved.picked === 'number' &&
				Number.isInteger(saved.picked) &&
				saved.picked >= 0 &&
				saved.picked < sample.choices.length
			) {
				picked = saved.picked;
			}
		} catch {
			// Storage unavailable: the sample starts unanswered.
		}
	});

	function select(index: number): void {
		picked = index;
		void putSettingValue(DEMO_PREDICT_KEY, {
			trackId: sample.trackId,
			lessonId: sample.lessonId,
			stepNumber: sample.stepNumber,
			picked: index,
			checked: true
		}).catch(() => {});
	}

	async function resetDemo(): Promise<void> {
		picked = undefined;
		await deleteSettingValue(DEMO_PREDICT_KEY).catch(() => {});
		await tick();
		radioGroup?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus();
	}

	function choiceClass(index: number): string {
		const base =
			'flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-4 py-2 transition-colors duration-150 ease-out focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-map-raised focus-within:outline-none';
		if (picked === index) {
			return (
				base +
				(verdict === 'correct'
					? ' border-map-accent bg-map-panel font-medium text-map-ink'
					: ' border-red-500 bg-red-50 font-medium text-red-950 dark:border-red-600 dark:bg-red-950 dark:text-red-100')
			);
		}
		return base + ' border-map-line bg-transparent text-map-ink hover:border-map-accent';
	}

	function radioClass(index: number): string {
		const base =
			'flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ease-out';
		if (picked === index) {
			return (
				base + (verdict === 'correct' ? ' border-map-accent' : ' border-red-500 dark:border-red-500')
			);
		}
		return base + ' border-map-soft';
	}
</script>

<div class="min-w-0">
	<p class="font-mono text-xs tracking-[0.08em] text-map-soft uppercase">
		Sample lesson · {sample.trackTitle} lesson {sample.lessonNumber} · Pick an answer
	</p>

	<div
		class="mt-2.5 grid min-w-0 overflow-hidden rounded-xl border border-map-line bg-map-raised lg:grid-cols-2"
	>
		<div class="min-w-0 border-b border-map-line lg:border-r lg:border-b-0">
			<div
				class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-map-line px-5 py-3.5 font-mono text-xs"
			>
				<span class="tracking-[0.04em] text-map-accent">
					{sample.trackTitle} / {sample.moduleTitle} / {sample.lessonTitle}
				</span>
				<span class="text-map-soft">
					Lesson {lessonNumber} of {sample.lessonTotal}
				</span>
			</div>
			<div
				role="group"
				aria-label={`${sample.trackTitle} code`}
				class="overflow-x-auto px-5 py-5 sm:px-6"
			>
				<pre
					class="min-w-max font-mono text-[13px] leading-6 text-map-ink">{#if sample.highlightedCode && sample.highlightedCode.lines.length === lines.length}{#each lines as _line, i (i)}{@const lineTokens = sample.highlightedCode.lines[i] ?? []}<span class="flex min-h-6"><span
								aria-hidden="true"
								class="mr-4 w-5 shrink-0 text-right text-map-code-line select-none"
							>{i + 1}</span><span>{#each lineTokens as token, ti (ti)}{#if token.light}<span
										class="sw-token"
										style="--sw-light:{token.light}{token.dark ? ';--sw-dark:' + token.dark : ''}"
										>{token.text}</span
									>{:else}{token.text}{/if}{/each}</span></span
						>{/each}{:else}{#each lines as line, i (i)}<span class="flex min-h-6"><span
								aria-hidden="true"
								class="mr-4 w-5 shrink-0 text-right text-map-code-line select-none"
							>{i + 1}</span><span>{line || ' '}</span></span
						>{/each}{/if}</pre>
			</div>
		</div>

		<div class="min-w-0 p-6 sm:p-8">
			<p class="font-mono text-xs tracking-[0.04em] text-map-accent uppercase">
				Predict · Step {String(sample.stepNumber).padStart(2, '0')} of {String(sample.stepTotal).padStart(2, '0')}
			</p>
			<h2
				id="sample-question"
				class="mt-2 text-2xl font-semibold tracking-[-0.02em] text-map-ink"
			>
				{sample.question}
			</h2>

			<div
				bind:this={radioGroup}
				role="radiogroup"
				aria-labelledby="sample-question"
				class="mt-4 flex flex-col gap-2"
			>
				{#each sample.choices as choice, i (i)}
					<label class={choiceClass(i)}>
						<input
							type="radio"
							name="sample-predict"
							value={i}
							checked={picked === i}
							onchange={() => select(i)}
							class="sr-only"
						/>
						<span aria-hidden="true" class={radioClass(i)}>
							{#if picked === i}
								<span
									class="size-2 rounded-full {verdict === 'correct'
										? 'bg-map-accent'
										: 'bg-red-500'}"
								></span>
							{/if}
						</span>
						<span class="min-w-0 text-[15px] leading-5 break-words">{choice}</span>
						{#if picked === i && verdict === 'correct'}
							<span class="ml-auto font-mono text-xs tracking-[0.04em] text-map-accent">
								CORRECT
							</span>
						{/if}
					</label>
				{/each}
			</div>

			<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
				{#if verdict}
					<div
						class="map-feedback-in rounded-lg border p-3 text-sm leading-relaxed {verdict ===
						'correct'
							? 'border-map-accent/40 bg-map-panel text-map-ink'
							: 'border-red-400/60 bg-red-50 text-red-950 dark:border-red-700 dark:bg-red-950 dark:text-red-100'}"
					>
						<p class="font-semibold">{verdict === 'correct' ? '✓ Correct' : '! Not quite'}</p>
						<SayText text={explanation} allowLinks />
					</div>
				{/if}
			</div>

			<div class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
				<a
					href={`/learn/${sample.trackId}/${sample.lessonId}`}
					class="inline-flex min-h-11 items-center text-sm font-semibold text-map-accent underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-raised focus-visible:outline-none"
				>
					Open this lesson →
				</a>
				{#if picked !== undefined}
					<button
						type="button"
						onclick={resetDemo}
						class="inline-flex min-h-11 items-center text-sm text-map-soft underline underline-offset-4 hover:text-map-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-raised focus-visible:outline-none"
					>
						Try again
					</button>
				{/if}
			</div>
		</div>
	</div>
</div>

<style>
	@keyframes map-feedback-in {
		from {
			opacity: 0;
			transform: translateY(-2px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	.map-feedback-in {
		animation: map-feedback-in 180ms ease-out;
	}
</style>

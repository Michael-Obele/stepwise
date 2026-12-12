<script lang="ts">
	import type { RecapStep } from '../../content/types';
	import SayText from './SayText.svelte';
	let {
		step,
		finished,
		examMode = false,
		submitted = false,
		nextConcept = null,
		probe = false,
		sources = [],
		onFinish
	}: { step: RecapStep; finished: boolean; examMode?: boolean; submitted?: boolean; nextConcept?: { slug: string; title: string; href: string } | null; probe?: boolean; sources?: string[]; onFinish: () => void } = $props();
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<ul class="list-disc space-y-2 pl-5">
	{#each step.bullets as bullet}<li>{bullet}</li>{/each}
</ul>
{#if step.nextConcept}
	<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">Next concept: {#if nextConcept && nextConcept.slug === step.nextConcept}<a href={nextConcept.href} class="text-emerald-700 underline dark:text-emerald-400 rounded-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{nextConcept.title}</a>{:else}{step.nextConcept}{/if}</p>
{/if}
{#if sources.length > 0}
	<div class="mt-4">
		<p class="text-sm font-medium text-neutral-700 dark:text-neutral-300">Official docs</p>
		<ul class="mt-1 space-y-1 text-sm">
			{#each sources as source}
				<li><a href={source} target="_blank" rel="noreferrer" class="break-all text-emerald-800 underline dark:text-emerald-300 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">{source}</a></li>
			{/each}
		</ul>
	</div>
{/if}
<div aria-live="polite" aria-atomic="true" class="mt-5 min-h-6">
	{#if submitted}
		<p class="rounded-lg bg-neutral-100 dark:bg-pine-800 p-3 text-sm text-neutral-800 dark:text-neutral-200">Exam submitted.</p>
	{:else if finished}
		<p class="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">{probe ? 'Concept tested out.' : 'Lesson finished.'}</p>
	{:else}
		<button
			type="button"
			onclick={onFinish}
			class="rounded-lg bg-emerald-700 px-5 py-2 min-h-11 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
		>{examMode ? 'Submit exam' : 'Finish lesson'}</button>
	{/if}
</div>

<script lang="ts">
	import type { RecapStep } from '#lib/content/types';
import { Button } from '#lib/components/ui/button/index.js';
	import SayText from './SayText.svelte';
	import DocsLine from './DocsLine.svelte';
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
	<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">Next concept: {#if nextConcept && nextConcept.slug === step.nextConcept}<a href={nextConcept.href} class="text-emerald-700 underline dark:text-emerald-400 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{nextConcept.title}</a>{:else}{step.nextConcept}{/if}</p>
{/if}
<DocsLine {sources} />
<div aria-live="polite" aria-atomic="true" class="mt-5 min-h-6">
	{#if submitted}
		<p class="rounded-xl bg-neutral-100 dark:bg-pine-800 p-3 text-sm text-neutral-800 dark:text-neutral-200">Exam submitted.</p>
	{:else if finished}
		<p class="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">{probe ? 'Concept tested out.' : 'Lesson finished.'}</p>
	{:else}
		<Button variant="default"
			type="button"
			onclick={onFinish}
			class="rounded-md bg-emerald-700 px-5 py-2 min-h-11 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none hover:bg-emerald-700"
		>{examMode ? 'Submit exam' : 'Finish lesson'}</Button>
	{/if}
</div>

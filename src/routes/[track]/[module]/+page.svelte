<script lang="ts">
	import { onMount } from 'svelte';
	import { finishedConceptIds, lessonIsLocked, missingConceptPrerequisites, missingPrerequisites, nextLessonInOrder, unfinishedProbeConcepts } from '../../../lib/progress/logic';
	import { loadProgress } from '../../../lib/progress/store';
	import { Button } from '../../../lib/components/ui/button/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let mounted = $state(false);
	let storageOk = $state(true);
	let storageError = $state('');
	let finishedKeys = $state<Set<string>>(new Set());

	const finishedConcepts = $derived(finishedConceptIds(data.allLessons, finishedKeys));
	const conceptTitles = $derived.by(() => {
		const map = new Map<string, string>();
		for (const c of data.concepts) if (!map.has(c.conceptId)) map.set(c.conceptId, c.title);
		return map;
	});
	function conceptTitle(id: string): string {
		return conceptTitles.get(id) ?? id;
	}
	function isFinished(lessonId: string): boolean {
		return finishedKeys.has(data.track.id + '/' + lessonId);
	}
	function missingConceptTitles(prerequisites: string[]): string[] {
		return missingConceptPrerequisites(data.track.id, prerequisites, finishedConcepts).map(conceptTitle);
	}
	function missingFor(lessonId: string, prerequisites: string[]): string[] {
		return missingPrerequisites(
			{ trackId: data.track.id, lessonId, conceptId: '', prerequisites },
			finishedConcepts
		).map(conceptTitle);
	}
	// One definition everywhere: the track-wide next lesson in catalog order.
	const nextLesson = $derived(mounted && storageOk ? nextLessonInOrder(data.allLessons, finishedKeys) : undefined);
	const upNextId = $derived(nextLesson?.lessonId);

	onMount(async () => {
		try {
			const progress = await loadProgress();
			finishedKeys = new Set(progress.finished.map((f) => f.id));
			mounted = true;
		} catch {
			// IndexedDB unavailable: stay unmounted so no lock/finished state
			// is derived from empty progress, and show the storage banner.
			storageOk = false;
			storageError = 'Progress cannot be read in this browser (IndexedDB unavailable). Lessons still work.';
		}
	});
</script>

<main class="mx-auto w-full max-w-3xl px-4 py-10">
	<a href={'/' + data.track.id} class="inline-flex min-h-11 items-center text-sm text-emerald-700 underline decoration-emerald-700/40 underline-offset-4 dark:text-emerald-400 rounded-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{data.track.title}</a>
	<h1 class="mt-2 text-3xl font-semibold">{data.mod.title}</h1>
	<p class="mt-1 text-neutral-600 dark:text-neutral-400">{data.mod.outcome}</p>
	{#if storageError}
		<p class="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100" role="alert">{storageError}</p>
	{/if}
	{#if data.lessonMetas.length === 0}
	<p class="mt-8 text-neutral-600 dark:text-neutral-400">No lessons in this module yet.</p>
	{/if}
	<ol class="mt-8 flex flex-col gap-3">
		{#each data.lessonMetas as lesson}
			{@const missing = missingFor(lesson.lessonId, lesson.prerequisites)}
			{@const locked = mounted && storageOk && lessonIsLocked({ trackId: data.track.id, lessonId: lesson.lessonId, conceptId: lesson.conceptId, prerequisites: lesson.prerequisites }, finishedConcepts, finishedKeys)}
			<li>
				{#if locked}
					<div
						class="block rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 text-neutral-500 dark:text-neutral-400 shadow-sm"
					>
						<span class="flex flex-wrap items-center gap-2 font-medium">
							<a
								href={'/learn/' + data.track.id + '/' + lesson.lessonId}
								class="inline-flex min-h-11 items-center font-medium text-neutral-500 underline decoration-emerald-700/40 underline-offset-4 hover:underline dark:text-neutral-400 rounded-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{lesson.title}</a
							>
							<span class="rounded-full bg-neutral-500 px-2 py-0.5 text-xs font-bold text-white">Locked</span>
						</span>
						<span class="mt-1 block text-sm">Locked: finish {missing.join(', ')} first. You can still open it.</span>
						<span class="mt-1 block text-sm text-neutral-600 dark:text-neutral-400">
							{conceptTitle(lesson.conceptId)} · about {lesson.minutes} minutes
						</span>
					</div>
				{:else}
					<a
						href={'/learn/' + data.track.id + '/' + lesson.lessonId}
						class="block rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 shadow-sm hover:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none {upNextId === lesson.lessonId ? 'ring-2 ring-emerald-700' : ''}"
					>
						<span class="flex flex-wrap items-center gap-2 font-medium">
							{lesson.title}
							{#if upNextId === lesson.lessonId}
								<span class="rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Up next</span>
							{/if}
							{#if mounted && storageOk && isFinished(lesson.lessonId)}
								<span class="rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Finished</span>
							{/if}
						</span>
						<span class="mt-1 block text-sm text-neutral-600 dark:text-neutral-400">
							{conceptTitle(lesson.conceptId)} · about {lesson.minutes} minutes
						</span>
					</a>
				{/if}
			</li>
		{/each}
	</ol>
	{#if mounted && storageOk}
		{@const probeConcepts = unfinishedProbeConcepts(data.concepts, finishedConcepts, data.mod.id)}
		{#if probeConcepts.length > 0}
			<section aria-labelledby="test-out-heading" class="mt-8 rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 shadow-sm">
				<h2 id="test-out-heading" class="text-base font-semibold">Already know a concept?</h2>
				<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Skip straight to its test-out lesson. Finishing it counts the same as finishing any lesson that teaches the concept.</p>
				<ul class="mt-3 flex flex-col gap-2">
					{#each probeConcepts as concept}
						{@const missingConcept = missingConceptTitles(concept.prerequisites)}
						<li class="flex flex-wrap items-center gap-2 text-sm">
							{#if missingConcept.length > 0}
								<Button variant="outline"
									type="button"
									disabled
									class="min-h-11 cursor-not-allowed rounded-lg border-neutral-300 px-3 py-1 text-xs font-medium text-neutral-500 opacity-60 hover:bg-transparent hover:text-neutral-500 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:text-neutral-400 dark:hover:bg-transparent dark:hover:text-neutral-400"
								>Test out: {concept.title}</Button>
								<span class="text-neutral-500 dark:text-neutral-400">Locked: finish {missingConcept.join(', ')} first</span>
							{:else}
								<a
									href={'/learn/' + data.track.id + '/' + concept.probeLessonId}
									class="inline-flex min-h-11 items-center rounded-lg border border-emerald-700 px-3 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:text-emerald-300 dark:hover:bg-emerald-950"
								>Test out: {concept.title}</a>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}
</main>

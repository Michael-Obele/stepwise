<script lang="ts">
	import { onMount } from 'svelte';
	import { finishedConceptIds, lessonIsLocked, missingConceptPrerequisites, nextLessonInOrder, unfinishedProbeConcepts } from '#lib/progress/logic';
	import { loadProgress } from '#lib/progress/store';
	import { loadContentOverlay, mergeCompanionCatalog, type CompanionCatalog } from '#lib/runner/contentSync';
	import { Button } from '#lib/components/ui/button/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let mounted = $state(false);
	let storageOk = $state(true);
	let storageError = $state('');
	let finishedKeys = $state<Set<string>>(new Set());
	let overlay = $state<{ catalog: CompanionCatalog; markers: { tracks: Set<string>; lessons: Set<string> } } | null>(null);
	const newMarkers = $derived(overlay?.markers ?? { tracks: new Set<string>(), lessons: new Set<string>() });
	const displayTrack = $derived(overlay ? mergeCompanionCatalog([{ track: data.track, modules: [], lessons: data.allLessons, concepts: data.concepts, error: null }], overlay.catalog)[0] ?? null : null);
	const displayAllLessons = $derived(displayTrack?.lessons ?? data.allLessons);
	const displayLessonMetas = $derived(displayAllLessons.filter((l) => l.moduleId === data.mod.id));
	const displayConcepts = $derived(displayTrack?.concepts ?? data.concepts);

	const finishedConcepts = $derived(finishedConceptIds(displayAllLessons, finishedKeys));
	const conceptTitles = $derived.by(() => {
		const map = new Map<string, string>();
		for (const c of displayConcepts) if (!map.has(c.conceptId)) map.set(c.conceptId, c.title);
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
	// One definition everywhere: the track-wide next lesson in catalog order.
	const nextLesson = $derived(mounted && storageOk ? nextLessonInOrder(displayAllLessons, finishedKeys) : undefined);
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
		void loadContentOverlay([data.track]).then((o) => { overlay = o; }).catch(() => {});
	});
</script>

<svelte:head>
	<title>{data.mod.title} · {data.track.title} · Stepwise</title>
</svelte:head>

<main class="mx-auto w-full max-w-4xl px-4 py-10">
	<a href={'/' + data.track.id} class="inline-flex min-h-11 items-center text-sm text-emerald-700 underline decoration-emerald-700/40 underline-offset-4 dark:text-emerald-400 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{data.track.title}</a>
	<h1 class="mt-2 text-3xl font-semibold">{data.mod.title}</h1>
	<p class="mt-1 text-neutral-600 dark:text-neutral-400">{data.mod.outcome}</p>
	{#if storageError}
		<p class="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100" role="alert">{storageError}</p>
	{/if}
	{#if displayLessonMetas.length === 0}
	<p class="mt-8 text-neutral-600 dark:text-neutral-400">No lessons in this module yet. <a href="/setup/build" class="inline-flex min-h-11 items-center font-medium text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Add a lesson with AI</a></p>
	{:else}
	<p class="mt-8 text-sm text-neutral-600 dark:text-neutral-400">Locked lessons are marked. Finish the earlier lesson to unlock, or open it anyway.</p>
	{/if}
	<ol class="mt-3 flex flex-col gap-3">
		{#each displayLessonMetas as lesson (lesson.lessonId)}
			{@const locked = mounted && storageOk && lessonIsLocked({ trackId: data.track.id, lessonId: lesson.lessonId, conceptId: lesson.conceptId, prerequisites: lesson.prerequisites }, finishedConcepts, finishedKeys)}
			<li>
				{#if locked}
					<div
						class="block rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 text-neutral-600 dark:text-neutral-400 shadow-sm"
					>
						<span class="flex flex-wrap items-center gap-2 font-medium">
							<a
								href={'/learn/' + data.track.id + '/' + lesson.lessonId}
								class="inline-flex min-h-11 items-center font-medium text-neutral-600 underline decoration-emerald-700/40 underline-offset-4 hover-link dark:text-neutral-400 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{lesson.title}</a
							>
							{#if newMarkers.lessons.has(data.track.id + '/' + lesson.lessonId)}<span class="ml-1.5 rounded-md bg-primary px-1.5 py-0.5 align-middle text-xs font-semibold text-primary-foreground">New</span>{/if}
							<span class="rounded-md bg-neutral-500 px-2 py-0.5 text-xs font-bold text-white">Locked</span>
						</span>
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
							{#if newMarkers.lessons.has(data.track.id + '/' + lesson.lessonId)}<span class="ml-1.5 rounded-md bg-primary px-1.5 py-0.5 align-middle text-xs font-semibold text-primary-foreground">New</span>{/if}
							{#if upNextId === lesson.lessonId}
								<span class="rounded-md bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Up next</span>
							{/if}
							{#if mounted && storageOk && isFinished(lesson.lessonId)}
								<span class="rounded-md bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Finished</span>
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
		{@const probeConcepts = unfinishedProbeConcepts(displayConcepts, finishedConcepts, data.mod.id)}
		{#if probeConcepts.length > 0}
			<section aria-labelledby="test-out-heading" class="mt-8 rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 shadow-sm">
				<h2 id="test-out-heading" class="text-base font-semibold">Already know a concept?</h2>
				<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Skip straight to its test-out lesson. Finishing it counts the same as finishing any lesson that teaches the concept.</p>
				<ul class="mt-3 flex flex-col gap-2">
					{#each probeConcepts as concept (concept.conceptId)}
						{@const missingConcept = missingConceptTitles(concept.prerequisites)}
						<li class="flex flex-wrap items-center gap-2 text-sm">
							{#if missingConcept.length > 0}
								<Button variant="outline"
									type="button"
									disabled
									class="min-h-11 cursor-not-allowed rounded-md border-neutral-300 px-3 py-1 text-xs font-medium text-neutral-600 disabled:opacity-100 hover-quiet hover:text-neutral-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:text-neutral-400 dark:hover:text-neutral-400"
								>Test out: {concept.title}</Button>
								<span class="text-neutral-600 dark:text-neutral-400">Locked: finish {missingConcept.join(', ')} first</span>
							{:else}
								<a
									href={'/learn/' + data.track.id + '/' + concept.probeLessonId}
									class="inline-flex min-h-11 items-center rounded-md border border-emerald-700 px-3 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:text-emerald-300 dark:hover:bg-emerald-950"
								>Test out: {concept.title}</a>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}
</main>

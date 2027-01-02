<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from '$app/env';
	import { goto, invalidateAll } from '$app/navigation';
	import DeleteTrackDialog from '#lib/components/track/DeleteTrackDialog.svelte';
	import MarkdownText from '#lib/components/player/MarkdownText.svelte';
	import { finishedConceptIds, lessonIsLocked, missingConceptPrerequisites, nextLessonInOrder, unfinishedProbeConcepts } from '#lib/progress/logic';
	import { loadProgress } from '#lib/progress/store';
	import { loadContentOverlay, mergeCompanionCatalog, type CompanionCatalog } from '#lib/runner/contentSync';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Collapsible from '#lib/components/ui/collapsible/index.js';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let mounted = $state(false);
	let storageOk = $state(true);
	let storageError = $state('');
	let setupOpen = $state(
		browser && window.location.hash === '#install-and-runner-setup'
	);
	let finishedKeys = $state<Set<string>>(new Set());
	let overlay = $state<{ catalog: CompanionCatalog; markers: { tracks: Set<string>; lessons: Set<string> }; readmeByTrack: Record<string, string> } | null>(null);
	const newMarkers = $derived(overlay?.markers ?? { tracks: new Set<string>(), lessons: new Set<string>() });
	const readme = $derived(data.readme ?? overlay?.readmeByTrack[data.track.id] ?? null);
	const displayTrack = $derived(overlay ? mergeCompanionCatalog([{ track: data.track, modules: data.modules, lessons: data.lessons, concepts: data.concepts, error: null }], overlay.catalog)[0] ?? null : null);
	const displayModules = $derived(displayTrack?.modules ?? data.modules);
	const displayLessons = $derived(displayTrack?.lessons ?? data.lessons);
	const displayConcepts = $derived(displayTrack?.concepts ?? data.concepts);

	const finishedConcepts = $derived(finishedConceptIds(displayLessons, finishedKeys));
	const finishedCount = $derived(displayLessons.filter((l) => finishedKeys.has(data.track.id + '/' + l.lessonId)).length);
	const nextLesson = $derived(mounted && storageOk ? nextLessonInOrder(displayLessons, finishedKeys) : undefined);
	const nextLessonIndex = $derived(nextLesson ? displayLessons.findIndex((l) => l.lessonId === nextLesson.lessonId) : -1);
	const nextModuleTitle = $derived(nextLesson ? (displayModules.find((m) => m.id === nextLesson.moduleId)?.title ?? nextLesson.moduleId) : '');
	// The "current" module is the one holding the next lesson; before progress
	// loads that falls back to the first module with an unfinished lesson.
	const currentModuleId = $derived(
		nextLesson?.moduleId ??
			displayModules.find((mod) => displayLessons.some((lesson) => lesson.moduleId === mod.id && !isFinished(lesson.lessonId)))?.id ??
			displayModules[0]?.id
	);
	let moduleOpen = $state<Record<string, boolean>>({});
	function moduleIsOpen(moduleId: string): boolean {
		return moduleOpen[moduleId] ?? moduleId === currentModuleId;
	}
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
		void loadContentOverlay([data.track]).then((o) => {
			overlay = { catalog: o.catalog, markers: o.markers, readmeByTrack: o.readmeByTrack };
		}).catch(() => {});
	});
</script>

<svelte:head>
	<title>{data.track.title} · Stepwise</title>
</svelte:head>

<main class="mx-auto w-full max-w-4xl px-4 py-10">
	<a href="/lessons" class="inline-flex min-h-11 items-center text-sm text-emerald-700 underline decoration-emerald-700/40 underline-offset-4 dark:text-emerald-400 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">All lessons</a>
	<h1 class="mt-2 text-3xl font-semibold">{data.track.title}</h1>
	<p class="mt-1 text-neutral-600 dark:text-neutral-400">{data.track.languageVersion}</p>
	{#if !mounted && storageOk}
		<p class="mt-4 text-sm text-neutral-600 dark:text-neutral-400" aria-live="polite">Checking your progress…</p>
	{/if}
	{#if mounted && storageOk}
		<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{finishedCount} of {displayLessons.length} lessons finished</p>
	{/if}
	{#if storageError}
		<p class="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100" role="alert">{storageError}</p>
	{/if}
	{#if nextLesson}
		<section aria-labelledby="next-lesson-heading" class="mt-6 rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 shadow-sm">
			<p class="text-xs font-bold tracking-wide text-emerald-800 dark:text-emerald-300">{finishedCount === 0 ? 'Start here' : 'Continue here'}</p>
			<h2 id="next-lesson-heading" class="mt-1 text-xl font-semibold">{nextLesson.title}{#if newMarkers.lessons.has(data.track.id + '/' + nextLesson.lessonId)}<span class="ml-1.5 rounded-md bg-primary px-1.5 py-0.5 align-middle text-xs font-semibold text-primary-foreground">New</span>{/if}</h2>
			<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{nextModuleTitle} · {conceptTitle(nextLesson.conceptId)} · about {nextLesson.minutes} minutes · Lesson {nextLessonIndex + 1} of {displayLessons.length}</p>
			<a href={'/learn/' + data.track.id + '/' + nextLesson.lessonId} class="mt-4 inline-flex min-h-12 items-center rounded-md bg-primary px-6 py-3 font-medium text-primary-foreground shadow-sm hover:bg-primary/80 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{finishedCount === 0 ? 'Start this lesson' : 'Continue this lesson'}</a>
		</section>
	{:else if mounted && storageOk && displayLessons.length > 0 && finishedCount > 0 && finishedCount === displayLessons.length}
		<p class="mt-4 text-sm text-neutral-600 dark:text-neutral-400">All lessons in this track are finished.</p>
	{/if}
	{#if readme}
		<Collapsible.Root bind:open={setupOpen}>
			<section id="install-and-runner-setup" aria-labelledby="track-readme-heading" class="mt-6 rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 shadow-sm scroll-mt-32">
				<Collapsible.Trigger class="group flex min-h-11 w-full items-center justify-between gap-2 rounded-md text-left focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">
					<span><span id="track-readme-heading" class="block text-lg font-semibold">Install and runner setup</span><span class="mt-0.5 block text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">Only needed to run code on your machine. Reading lessons never needs this.</span></span>
					<ChevronDownIcon class="size-5 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
				</Collapsible.Trigger>
				<Collapsible.Content>
					<MarkdownText text={readme} class="mt-3" />
				</Collapsible.Content>
			</section>
		</Collapsible.Root>
	{/if}
	<div class="mt-8 flex flex-col gap-4">
		{#if displayLessons.length > 0}
			<p class="text-sm text-neutral-600 dark:text-neutral-400">Locked lessons are marked. Finish the earlier lesson to unlock, or open it anyway.</p>
		{/if}
		{#if displayModules.length === 0}
			<p class="text-neutral-600 dark:text-neutral-400">No modules in this track yet.</p>
			<p class="mt-2">
				<a href="/setup/build" class="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground hover:bg-primary/80 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">Add a lesson with AI</a>
			</p>
		{/if}
		{#each displayModules as mod (mod.id)}
			{@const moduleLessons = displayLessons.filter((l) => l.moduleId === mod.id)}
			{@const doneCount = moduleLessons.filter((l) => isFinished(l.lessonId)).length}
			<section class="rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 shadow-sm">
				<a href={'/' + data.track.id + '/' + mod.id} class="inline-flex min-h-11 items-center underline decoration-emerald-700/40 underline-offset-4 hover-link">
					<h2 class="text-lg font-semibold">{mod.title}</h2>
				</a>
				<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{mod.outcome}</p>
				{#if moduleLessons.length === 0}
					<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">No lessons in this module yet. <a href="/setup/build" class="inline-flex min-h-11 items-center font-medium text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Add a lesson with AI</a></p>
				{:else}
					<Collapsible.Root open={moduleIsOpen(mod.id)} onOpenChange={(open) => (moduleOpen[mod.id] = open)}>
						<Collapsible.Trigger aria-label={`${mod.title}: ${moduleLessons.length} lessons, ${mounted && storageOk ? doneCount : 0} finished`} class="group mt-1 flex min-h-11 w-full items-center justify-between gap-2 rounded-md text-left text-xs text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100">
							<span class="font-medium">{moduleLessons.length} lessons{#if mounted && storageOk} · {doneCount} finished{/if}</span>
							<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
						</Collapsible.Trigger>
						<Collapsible.Content forceMount class="data-[state=closed]:hidden">
							<ul class="mt-3 flex flex-col gap-2">
							{#each moduleLessons as lesson (lesson.lessonId)}
								{@const locked = mounted && storageOk && lessonIsLocked({ trackId: data.track.id, lessonId: lesson.lessonId, conceptId: lesson.conceptId, prerequisites: lesson.prerequisites }, finishedConcepts, finishedKeys)}
								<li class="flex flex-wrap items-center gap-2 text-sm">
									{#if locked}
										<a
											href={'/learn/' + data.track.id + '/' + lesson.lessonId}
											class="inline-flex min-h-11 items-center font-medium text-neutral-600 underline decoration-emerald-700/40 underline-offset-4 hover-link dark:text-neutral-400 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{lesson.title}{#if newMarkers.lessons.has(data.track.id + '/' + lesson.lessonId)}<span class="ml-1.5 rounded-md bg-primary px-1.5 py-0.5 align-middle text-xs font-semibold text-primary-foreground">New</span>{/if}</a
										>
										<span class="rounded-md bg-neutral-500 px-2 py-0.5 text-xs font-bold text-white">Locked</span>
									{:else}
										<a
											href={'/learn/' + data.track.id + '/' + lesson.lessonId}
											class="inline-flex min-h-11 items-center font-medium text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:decoration-emerald-700 dark:text-emerald-300 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{lesson.title}{#if newMarkers.lessons.has(data.track.id + '/' + lesson.lessonId)}<span class="ml-1.5 rounded-md bg-primary px-1.5 py-0.5 align-middle text-xs font-semibold text-primary-foreground">New</span>{/if}</a
										>
									{/if}
									{#if mounted && storageOk && isFinished(lesson.lessonId)}
										<span class="rounded-md bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Finished</span>
									{/if}
									{#if nextLesson?.lessonId === lesson.lessonId}
										<span class="rounded-md bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Up next</span>
									{/if}
									<a
										href={'/concepts/' + data.track.id + '/' + lesson.conceptId}
										class="inline-flex min-h-11 items-center text-xs text-emerald-700 underline dark:text-emerald-400 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{conceptTitle(lesson.conceptId)}</a
									>
									<span class="text-neutral-600 dark:text-neutral-400">about {lesson.minutes} minutes</span>
								</li>
							{/each}
							</ul>
						</Collapsible.Content>
					</Collapsible.Root>
				{/if}
				{#if mounted && storageOk}
					{@const probeConcepts = unfinishedProbeConcepts(displayConcepts, finishedConcepts, mod.id)}
					{#if probeConcepts.some((concept) => missingConceptPrerequisites(data.track.id, concept.prerequisites, finishedConcepts).length === 0)}
						<div class="mt-3">
							<p class="text-xs font-bold tracking-wide text-neutral-600 uppercase dark:text-neutral-400">Test out</p>
							<ul class="mt-1 flex flex-col gap-1">
								{#each probeConcepts as concept (concept.conceptId)}
									{@const missingConcept = missingConceptPrerequisites(data.track.id, concept.prerequisites, finishedConcepts).map(conceptTitle)}
									<li class="text-sm">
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
												class="inline-flex min-h-11 items-center rounded-md border border-emerald-700 px-3 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300 dark:hover:bg-emerald-950"
											>Test out: {concept.title}</a>
										{/if}
									</li>
								{/each}
							</ul>
						</div>
					{/if}
				{/if}
			</section>
		{/each}
	</div>

	<section
		aria-labelledby="delete-track-heading"
		class="mt-10 rounded-xl border border-red-200 bg-red-50/40 p-5 dark:border-red-900 dark:bg-red-950/30"
	>
		<h2 id="delete-track-heading" class="text-lg font-semibold">Delete this language</h2>
		<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
			Remove this track and its lessons from this copy. Use this to test importing the track
			again.
		</p>
		<div class="mt-3">
			<DeleteTrackDialog
				trackId={data.track.id}
				trackTitle={data.track.title}
				lessonCount={displayLessons.length}
				label={`Delete ${data.track.title}`}
				refreshOnDelete={false}
				onDeleted={async () => {
					await goto('/lessons');
					await invalidateAll().catch(() => {});
				}}
			/>
		</div>
	</section>
</main>

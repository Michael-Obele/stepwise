<script lang="ts">
	import { onMount } from 'svelte';
	import { finishedConceptIds, lessonIsLocked, missingPrerequisites, nextLessonInOrder } from '../../../../lib/progress/logic';
	import { loadProgress } from '../../../../lib/progress/store';
	import { safeSources } from '../../../../lib/content/sourceHref';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();

	// Mirror the track page lock badges. Locks are advisory guidance only:
	// links stay clickable, and /learn never enforces them. Badges render
	// only after progress loads, so an IndexedDB failure shows no badges
	// instead of false locks.
	let mounted = $state(false);
	let finishedKeys = $state<Set<string>>(new Set());
	const finishedConcepts = $derived(finishedConceptIds(data.allLessons, finishedKeys));
	const nextLesson = $derived(mounted ? nextLessonInOrder(data.allLessons, finishedKeys) : undefined);
	function isFinished(lessonId: string): boolean {
		return finishedKeys.has(data.track.id + '/' + lessonId);
	}
	function missingTitles(lesson: { trackId: string; prerequisites: string[] }): string[] {
		return missingPrerequisites(
			{ trackId: lesson.trackId, lessonId: '', conceptId: '', prerequisites: lesson.prerequisites },
			finishedConcepts
		).map((id) => data.conceptTitles[id] ?? id);
	}
	onMount(async () => {
		try {
			const progress = await loadProgress();
			finishedKeys = new Set(progress.finished.map((f) => f.id));
			mounted = true;
		} catch {
			// IndexedDB unavailable: show the lessons without lock state.
		}
	});
</script>

<main class="mx-auto w-full max-w-3xl px-4 py-10">
	<a href={'/' + data.track.id} class="inline-flex min-h-11 items-center text-sm text-emerald-700 underline decoration-emerald-700/40 underline-offset-4 dark:text-emerald-400 rounded-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{data.track.title}</a>
	<h1 class="mt-2 text-3xl font-semibold">{data.concept.title}</h1>
	{#if data.concept.prerequisites.length > 0}
		<p class="mt-1 text-neutral-600 dark:text-neutral-400">
			builds on
			{#each data.concept.prerequisites as pre, i}{i > 0 ? ', ' : ''}<a
					href={'/concepts/' + data.track.id + '/' + pre}
					class="inline-flex min-h-11 items-center text-emerald-700 underline dark:text-emerald-400 rounded-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{data.conceptTitles[pre] ?? pre}</a
				>{/each}
		</p>
	{/if}

	<h2 id="lessons-heading" class="mt-8 text-2xl font-semibold">Lessons</h2>
	{#if data.lessons.length === 0}
		<p class="mt-2 text-neutral-600 dark:text-neutral-400">No lessons teach this concept yet.</p>
	{:else}
		<ul class="mt-4 flex flex-col gap-4" aria-labelledby="lessons-heading">
			{#each data.lessons as lesson}
				{@const missing = missingTitles(lesson)}
				{@const locked = mounted && lessonIsLocked({ trackId: lesson.trackId, lessonId: lesson.lessonId, conceptId: lesson.conceptId, prerequisites: lesson.prerequisites }, finishedConcepts, finishedKeys)}
				{@const finished = mounted && isFinished(lesson.lessonId)}
				{@const safe = safeSources(lesson.sources)}
				<li class="rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 shadow-sm">
					<div class="flex flex-wrap items-center gap-2">
						<a
							href={'/learn/' + lesson.trackId + '/' + lesson.lessonId}
							class="inline-flex min-h-11 items-center text-lg font-semibold text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:underline dark:text-emerald-300 rounded-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{lesson.title}</a
						>
						{#if nextLesson && nextLesson.lessonId === lesson.lessonId && lesson.trackId === nextLesson.trackId}
							<span class="rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Up next</span>
						{/if}
					</div>
					<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
						{lesson.moduleTitle} · about {lesson.minutes} minutes
					</p>
					{#if locked}
						<p id={'lock-' + lesson.lessonId} class="mt-3 flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
							<span class="rounded-full bg-neutral-200 px-2 py-0.5 font-bold text-neutral-800 dark:bg-pine-800 dark:text-neutral-100">Locked</span>
							Finish {missing.join(', ')} first
						</p>
						<a
							href={'/learn/' + lesson.trackId + '/' + lesson.lessonId}
							aria-describedby={'lock-' + lesson.lessonId}
							class="mt-2 inline-flex min-h-12 items-center rounded-md border border-neutral-300 px-5 font-medium text-neutral-800 hover:border-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:text-neutral-100 dark:hover:border-emerald-400">Open this lesson anyway</a
						>
					{:else if finished}
						<a
							href={'/learn/' + lesson.trackId + '/' + lesson.lessonId}
							class="mt-3 inline-flex min-h-12 items-center rounded-md border border-neutral-300 px-5 font-medium text-neutral-800 hover:border-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:text-neutral-100 dark:hover:border-emerald-400">Retake this lesson</a
						>
					{:else}
						<a
							href={'/learn/' + lesson.trackId + '/' + lesson.lessonId}
							class="mt-3 inline-flex min-h-12 items-center rounded-md bg-neutral-900 px-5 font-medium text-white hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200">Start this lesson</a
						>
					{/if}
					{#if finished}
						<p class="mt-2"><span class="rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Finished</span></p>
					{/if}
					{#if lesson.recapBullets.length > 0}
						<ul class="mt-3 list-disc space-y-1 pl-5 text-sm text-neutral-700 dark:text-neutral-300">
							{#each lesson.recapBullets as bullet}<li>{bullet}</li>{/each}
						</ul>
					{/if}
					{#if safe.length > 0}
						<p class="mt-3 text-sm font-medium text-neutral-700 dark:text-neutral-300">Official sources</p>
						<ul class="mt-1 space-y-1 text-sm">
							{#each safe as entry}
								<li>
									<a
										href={entry.href}
										title={entry.href}
										target="_blank"
										rel="noreferrer noopener"
										class="inline-flex min-h-11 items-center break-all rounded-sm text-sm text-neutral-600 underline decoration-neutral-400/50 underline-offset-2 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-emerald-300">{entry.label}</a
									>
								</li>
							{/each}
						</ul>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</main>

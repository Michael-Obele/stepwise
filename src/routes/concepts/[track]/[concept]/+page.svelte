<script lang="ts">
	import { onMount } from 'svelte';
	import { finishedConceptIds, lessonIsLocked, missingPrerequisites } from '../../../../lib/progress/logic';
	import { loadProgress } from '../../../../lib/progress/store';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();

	// Mirror the track page lock badges. Locks are advisory guidance only:
	// links stay clickable, and /learn never enforces them. Badges render
	// only after progress loads, so an IndexedDB failure shows no badges
	// instead of false locks.
	let mounted = $state(false);
	let finishedKeys = $state<Set<string>>(new Set());
	const finishedConcepts = $derived(finishedConceptIds(data.allLessons, finishedKeys));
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
	<a href={'/' + data.track.id} class="text-sm text-emerald-700 dark:text-emerald-400 rounded-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{data.track.title}</a>
	<h1 class="mt-2 text-3xl font-semibold">{data.concept.title}</h1>
	<p class="mt-1 text-neutral-600 dark:text-neutral-400">
		Concept <span class="font-mono">{data.concept.conceptId}</span>
		{#if data.concept.prerequisites.length > 0}
			· builds on
			{#each data.concept.prerequisites as pre, i}{i > 0 ? ', ' : ''}<a
					href={'/concepts/' + data.track.id + '/' + pre}
					class="text-emerald-700 underline dark:text-emerald-400 rounded-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{data.conceptTitles[pre] ?? pre}</a
				>{/each}
		{/if}
	</p>

	{#if data.lessons.length === 0}
		<p class="mt-8 text-neutral-600 dark:text-neutral-400">No lessons teach this concept yet.</p>
	{:else}
		<ul class="mt-8 flex flex-col gap-4">
			{#each data.lessons as lesson}
				{@const missing = missingTitles(lesson)}
				{@const locked = mounted && lessonIsLocked({ trackId: lesson.trackId, lessonId: lesson.lessonId, conceptId: lesson.conceptId, prerequisites: lesson.prerequisites }, finishedConcepts, finishedKeys)}
				<li class="rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 shadow-sm">
					<a
						href={'/learn/' + lesson.trackId + '/' + lesson.lessonId}
						class="text-lg font-semibold text-emerald-800 hover:underline dark:text-emerald-300 rounded-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{lesson.title}</a
					>
					<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
						{lesson.moduleTitle} · about {lesson.minutes} minutes
					</p>
					{#if mounted && isFinished(lesson.lessonId)}
						<p class="mt-2"><span class="rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Finished</span></p>
					{/if}
					{#if locked}
						<p class="mt-2 text-xs text-neutral-500 dark:text-neutral-400">Locked: finish {missing.join(', ')} first</p>
					{/if}
					{#if lesson.recapBullets.length > 0}
						<ul class="mt-3 list-disc space-y-1 pl-5 text-sm text-neutral-700 dark:text-neutral-300">
							{#each lesson.recapBullets as bullet}<li>{bullet}</li>{/each}
						</ul>
					{/if}
					{#if lesson.sources.length > 0}
						<p class="mt-3 text-sm font-medium text-neutral-700 dark:text-neutral-300">Official sources</p>
						<ul class="mt-1 space-y-1 text-sm">
							{#each lesson.sources as source}
								<li>
									<a
										href={source}
										target="_blank"
										rel="noreferrer"
										class="break-all text-emerald-800 underline dark:text-emerald-300 rounded-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{source}</a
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

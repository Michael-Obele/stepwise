<script lang="ts">
	import { onMount } from 'svelte';
	import { finishedConceptIds, missingPrerequisites } from '../../../lib/progress/logic';
	import { loadProgress } from '../../../lib/progress/store';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let mounted = $state(false);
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
	function missingFor(lessonId: string, prerequisites: string[]): string[] {
		return missingPrerequisites(
			{ trackId: data.track.id, lessonId, conceptId: '', prerequisites },
			finishedConcepts
		).map(conceptTitle);
	}
	const upNextId = $derived.by(() => {
		if (!mounted) return undefined;
		const lesson = data.lessonMetas.find(
			(l) => !isFinished(l.lessonId) && missingFor(l.lessonId, l.prerequisites).length === 0
		);
		return lesson?.lessonId;
	});

	onMount(async () => {
		try {
			const progress = await loadProgress();
			finishedKeys = new Set(progress.finished.map((f) => f.id));
		} catch {
			// IndexedDB unavailable: show lessons without lock state.
		}
		mounted = true;
	});
</script>

<main class="mx-auto w-full max-w-3xl px-4 py-10">
	<a href={'/' + data.track.id} class="text-sm text-emerald-700 dark:text-emerald-400">{data.track.title}</a>
	<h1 class="mt-2 text-3xl font-semibold">{data.mod.title}</h1>
	<p class="mt-1 text-neutral-600 dark:text-neutral-400">{data.mod.outcome}</p>
	<ol class="mt-8 flex flex-col gap-3">
		{#each data.lessonMetas as lesson}
			{@const missing = missingFor(lesson.lessonId, lesson.prerequisites)}
			{@const locked = mounted && missing.length > 0 && !isFinished(lesson.lessonId)}
			<li>
				{#if locked}
					<span
						class="block rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 text-neutral-500 dark:text-neutral-400"
					>
						<span class="font-medium">{lesson.title}</span>
						<span class="mt-1 block text-sm">Locked: finish {missing.join(', ')} first.</span>
					</span>
				{:else}
					<a
						href={'/learn/' + data.track.id + '/' + lesson.lessonId}
						class="block rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 shadow-sm hover:border-emerald-500 {upNextId === lesson.lessonId ? 'ring-2 ring-emerald-700' : ''}"
					>
						<span class="flex flex-wrap items-center gap-2 font-medium">
							{lesson.title}
							{#if upNextId === lesson.lessonId}
								<span class="rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Up next</span>
							{/if}
							{#if mounted && isFinished(lesson.lessonId)}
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
</main>

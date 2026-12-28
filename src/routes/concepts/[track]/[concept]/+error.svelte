<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { Button } from '#lib/components/ui/button/index.js';
	import {
		loadContentOverlay,
		type CompanionCatalogTrack,
		type CompanionConceptMeta,
		type CompanionLessonMeta
	} from '#lib/runner/contentSync';

	interface Rescue {
		entry: CompanionCatalogTrack;
		concept: CompanionConceptMeta;
		markers: { tracks: Set<string>; lessons: Set<string> };
	}

	const currentTrack = $derived(page.params.track ?? '');
	const currentConcept = $derived(page.params.concept ?? '');
	let pendingRescue = $state<{ track: string; concept: string; data: Rescue } | null>(null);
	let checkedKey = $state('');
	const rescue = $derived(
		page.status === 404 &&
			pendingRescue &&
			pendingRescue.track === currentTrack &&
			pendingRescue.concept === currentConcept
			? pendingRescue.data
			: null
	);
	const currentKey = $derived(currentTrack + ':' + currentConcept);
	const isPending = $derived(page.status === 404 && checkedKey !== currentKey);
	let activeKey = '';
	let lastStartedKey = '';
	let lastStartedRescued = false;

	function startRescue(track: string, conceptId: string): void {
		const key = track + ':' + conceptId;
		if (!track || !conceptId || (key === lastStartedKey && lastStartedRescued)) return;
		lastStartedKey = key;
		lastStartedRescued = false;
		pendingRescue = null;
		checkedKey = '';
		if (page.status !== 404) {
			checkedKey = key;
			return;
		}
		void loadContentOverlay([])
			.then((o) => {
				if (activeKey !== key || currentTrack !== track || currentConcept !== conceptId) {
					pendingRescue = null;
					return;
				}
				checkedKey = key;
				const entry = o.catalog.find((c) => c.track.id === track);
				const concept = entry?.concepts.find((c) => c.conceptId === conceptId);
				if (!entry || !concept) {
					pendingRescue = null;
					return;
				}
				pendingRescue = {
					track,
					concept: conceptId,
					data: { entry, concept, markers: o.markers }
				};
				lastStartedRescued = true;
			})
			.catch(() => {
				if (activeKey === key) {
					checkedKey = key;
					pendingRescue = null;
				}
			});
	}

	$effect(() => {
		activeKey = currentTrack + ':' + currentConcept;
	});

	onMount(() => startRescue(currentTrack, currentConcept));
	afterNavigate(() => startRescue(currentTrack, currentConcept));

	const conceptTitles = $derived.by(() => {
		const map = new Map<string, string>();
		for (const c of rescue?.entry.concepts ?? []) {
			if (!map.has(c.conceptId)) map.set(c.conceptId, c.title);
		}
		return map;
	});
	const moduleTitles = $derived.by(() => {
		const map = new Map<string, string>();
		for (const m of rescue?.entry.modules ?? []) {
			if (!map.has(m.id)) map.set(m.id, m.title);
		}
		return map;
	});
	const conceptLessons = $derived<CompanionLessonMeta[]>(
		rescue ? rescue.entry.lessons.filter((l) => l.conceptId === rescue.concept.conceptId) : []
	);
</script>

<svelte:head>
	{#if rescue}
		<title>{rescue.concept.title} · {rescue.entry.track.title} · Stepwise</title>
	{:else}
		<title>Page not found · Stepwise</title>
		<meta name="robots" content="noindex" />
	{/if}
</svelte:head>

{#if rescue}
	<main class="mx-auto w-full max-w-4xl px-4 py-10">
		<a href={'/' + rescue.entry.track.id} class="inline-flex min-h-11 items-center text-sm text-emerald-700 underline decoration-emerald-700/40 underline-offset-4 dark:text-emerald-400 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{rescue.entry.track.title}</a>
		<h1 class="mt-2 text-3xl font-semibold">{rescue.concept.title}</h1>
		{#if rescue.concept.prerequisites.length > 0}
			<p class="mt-1 text-neutral-600 dark:text-neutral-400">
				builds on
				{#each rescue.concept.prerequisites as pre, i (pre)}{i > 0 ? ', ' : ''}<a
						href={'/concepts/' + rescue.entry.track.id + '/' + pre}
						class="inline-flex min-h-11 items-center text-emerald-700 underline dark:text-emerald-400 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{conceptTitles.get(pre) ?? pre}</a
					>{/each}
			</p>
		{/if}

		<h2 id="lessons-heading" class="mt-8 text-2xl font-semibold">Lessons</h2>
		{#if conceptLessons.length === 0}
			<p class="mt-2 text-neutral-600 dark:text-neutral-400">No lessons teach this concept yet.</p>
		{:else}
			<ul class="mt-4 flex flex-col gap-4" aria-labelledby="lessons-heading">
				{#each conceptLessons as lesson (lesson.lessonId)}
					<li class="rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 shadow-sm">
						<div class="flex flex-wrap items-center gap-2">
							<a
								href={'/learn/' + rescue.entry.track.id + '/' + lesson.lessonId}
								class="inline-flex min-h-11 items-center text-lg font-semibold text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:decoration-emerald-700 dark:text-emerald-300 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{lesson.title}</a
							>
							{#if rescue.markers.lessons.has(rescue.entry.track.id + '/' + lesson.lessonId)}<span class="ml-1.5 rounded-md bg-primary px-1.5 py-0.5 align-middle text-xs font-semibold text-primary-foreground">New</span>{/if}
						</div>
						<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
							{moduleTitles.get(lesson.moduleId) ?? lesson.moduleId} · about {lesson.minutes} minutes
						</p>
						<a
							href={'/learn/' + rescue.entry.track.id + '/' + lesson.lessonId}
							class="mt-3 inline-flex min-h-12 items-center rounded-md bg-primary px-5 font-medium text-primary-foreground hover:bg-primary/80 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">Start this lesson</a
						>
					</li>
				{/each}
			</ul>
		{/if}
	</main>
{:else if isPending}
	<main class="mx-auto w-full max-w-4xl px-4 pt-6 pb-16">
		<p class="text-neutral-600 dark:text-neutral-400" aria-live="polite">Checking this device for locally added lessons…</p>
	</main>
{:else}
	<main class="mx-auto w-full max-w-4xl px-4 pt-6 pb-16">
		<h1 class="text-3xl font-semibold">
			{#if page.status === 404}
				Page not found
			{:else}
				Something went wrong
			{/if}
		</h1>
		<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">{page.error?.message ?? (page.status === 404 ? 'Concept not found' : 'An unexpected error occurred.')}</p>
		<p class="mt-6 flex flex-wrap items-center gap-3">
			<Button href="/lessons" variant="default" class="min-h-11 rounded-md px-5 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">All lessons</Button>
		</p>
	</main>
{/if}

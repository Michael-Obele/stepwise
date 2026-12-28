<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { Button } from '#lib/components/ui/button/index.js';
	import { loadProgress } from '#lib/progress/store';
	import {
		loadContentOverlay,
		type CompanionCatalogTrack,
		type CompanionLessonMeta
	} from '#lib/runner/contentSync';
	import type { Module } from '#lib/content/types';

	interface Rescue {
		entry: CompanionCatalogTrack;
		module: Module;
		markers: { tracks: Set<string>; lessons: Set<string> };
	}

	const currentTrack = $derived(page.params.track ?? '');
	const currentModule = $derived(page.params.module ?? '');
	let pendingRescue = $state<{ track: string; module: string; data: Rescue } | null>(null);
	let checkedKey = $state('');
	const rescue = $derived(
		page.status === 404 &&
			pendingRescue &&
			pendingRescue.track === currentTrack &&
			pendingRescue.module === currentModule
			? pendingRescue.data
			: null
	);
	const currentKey = $derived(currentTrack + ':' + currentModule);
	const isPending = $derived(page.status === 404 && checkedKey !== currentKey);
	let activeKey = '';
	let lastStartedKey = '';
	let lastStartedRescued = false;

	let finishedKeys = $state<Set<string>>(new Set());
	let progressLoaded = $state(false);

	function startRescue(track: string, moduleId: string): void {
		const key = track + ':' + moduleId;
		if (!track || !moduleId || (key === lastStartedKey && lastStartedRescued)) return;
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
				if (activeKey !== key || currentTrack !== track || currentModule !== moduleId) {
					pendingRescue = null;
					return;
				}
				checkedKey = key;
				const entry = o.catalog.find((c) => c.track.id === track);
				const mod = entry?.modules.find((m) => m.id === moduleId);
				if (!entry || !mod) {
					pendingRescue = null;
					return;
				}
				pendingRescue = { track, module: moduleId, data: { entry, module: mod, markers: o.markers } };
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
		activeKey = currentTrack + ':' + currentModule;
	});

	function loadFinished(): void {
		void loadProgress()
			.then((progress) => {
				finishedKeys = new Set(progress.finished.map((f) => f.id));
				progressLoaded = true;
			})
			.catch(() => {});
	}

	onMount(() => {
		startRescue(currentTrack, currentModule);
		loadFinished();
	});
	afterNavigate(() => startRescue(currentTrack, currentModule));

	const conceptTitles = $derived.by(() => {
		const map = new Map<string, string>();
		for (const c of rescue?.entry.concepts ?? []) {
			if (!map.has(c.conceptId)) map.set(c.conceptId, c.title);
		}
		return map;
	});
	function conceptTitle(id: string): string {
		return conceptTitles.get(id) ?? id;
	}
	function isFinished(lessonId: string): boolean {
		return finishedKeys.has(currentTrack + '/' + lessonId);
	}
	const moduleLessons = $derived<CompanionLessonMeta[]>(
		rescue ? rescue.entry.lessons.filter((l) => l.moduleId === rescue.module.id) : []
	);
</script>

<svelte:head>
	{#if rescue}
		<title>{rescue.module.title} · {rescue.entry.track.title} · Stepwise</title>
	{:else}
		<title>Page not found · Stepwise</title>
		<meta name="robots" content="noindex" />
	{/if}
</svelte:head>

{#if rescue}
	<main class="mx-auto w-full max-w-4xl px-4 py-10">
		<a href={'/' + rescue.entry.track.id} class="inline-flex min-h-11 items-center text-sm text-emerald-700 underline decoration-emerald-700/40 underline-offset-4 dark:text-emerald-400 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{rescue.entry.track.title}</a>
		<h1 class="mt-2 text-3xl font-semibold">{rescue.module.title}</h1>
		<p class="mt-1 text-neutral-600 dark:text-neutral-400">{rescue.module.outcome}</p>
		{#if moduleLessons.length === 0}
			<p class="mt-8 text-neutral-600 dark:text-neutral-400">No lessons in this module yet. <a href="/setup/build" class="inline-flex min-h-11 items-center font-medium text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Add a lesson with AI</a></p>
		{/if}
		<ol class="mt-3 flex flex-col gap-3">
			{#each moduleLessons as lesson (lesson.lessonId)}
				<li>
					<a
						href={'/learn/' + rescue.entry.track.id + '/' + lesson.lessonId}
						class="block rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 shadow-sm hover:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
					>
						<span class="flex flex-wrap items-center gap-2 font-medium">
							{lesson.title}
							{#if rescue.markers.lessons.has(rescue.entry.track.id + '/' + lesson.lessonId)}<span class="ml-1.5 rounded-md bg-primary px-1.5 py-0.5 align-middle text-xs font-semibold text-primary-foreground">New</span>{/if}
							{#if progressLoaded && isFinished(lesson.lessonId)}
								<span class="rounded-md bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Finished</span>
							{/if}
						</span>
						<span class="mt-1 block text-sm text-neutral-600 dark:text-neutral-400">
							{conceptTitle(lesson.conceptId)} · about {lesson.minutes} minutes
						</span>
					</a>
				</li>
			{/each}
		</ol>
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
		<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">{page.error?.message ?? (page.status === 404 ? 'Module not found' : 'An unexpected error occurred.')}</p>
		<p class="mt-6 flex flex-wrap items-center gap-3">
			{#if currentTrack}
				<Button href={'/' + currentTrack} variant="default" class="min-h-11 rounded-md px-5 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">Track lessons</Button>
			{/if}
			<Button href="/lessons" variant="outline" class="min-h-11 rounded-md border-neutral-300 px-5 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-transparent dark:hover:text-inherit">All lessons</Button>
		</p>
	</main>
{/if}

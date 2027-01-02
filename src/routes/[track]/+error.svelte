<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from '$app/env';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import MarkdownText from '#lib/components/player/MarkdownText.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Collapsible from '#lib/components/ui/collapsible/index.js';
	import { loadProgress } from '#lib/progress/store';
	import { loadContentOverlay, type CompanionCatalogTrack } from '#lib/runner/contentSync';

	interface Rescue {
		entry: CompanionCatalogTrack;
		markers: { tracks: Set<string>; lessons: Set<string> };
		readmeByTrack: Record<string, string>;
	}

	const currentTrack = $derived(page.params.track ?? '');
	let pendingRescue = $state<{ track: string; data: Rescue } | null>(null);
	let checkedKey = $state('');
	const rescue = $derived(
		page.status === 404 && pendingRescue && pendingRescue.track === currentTrack
			? pendingRescue.data
			: null
	);
	const isPending = $derived(page.status === 404 && checkedKey !== currentTrack);
	let activeKey = '';
	let lastStartedKey = '';
	let lastStartedRescued = false;

	let finishedKeys = $state<Set<string>>(new Set());
	let progressLoaded = $state(false);
	let setupOpen = $state(
		browser && window.location.hash === '#install-and-runner-setup'
	);

	function startRescue(track: string): void {
		const key = track;
		if (!track || (key === lastStartedKey && lastStartedRescued)) return;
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
				if (activeKey !== key || currentTrack !== track) {
					pendingRescue = null;
					return;
				}
				checkedKey = key;
				const entry = o.catalog.find((c) => c.track.id === track);
				if (!entry) {
					pendingRescue = null;
					return;
				}
				pendingRescue = {
					track,
					data: { entry, markers: o.markers, readmeByTrack: o.readmeByTrack }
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
		activeKey = currentTrack;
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
		startRescue(currentTrack);
		loadFinished();
	});
	afterNavigate(() => startRescue(currentTrack));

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
	const finishedCount = $derived(
		rescue
			? rescue.entry.lessons.filter((l) =>
					finishedKeys.has(rescue.entry.track.id + '/' + l.lessonId)
				).length
			: 0
	);
	const readme = $derived(rescue ? rescue.readmeByTrack[rescue.entry.track.id] : undefined);
</script>

<svelte:head>
	{#if rescue}
		<title>{rescue.entry.track.title} · Stepwise</title>
	{:else}
		<title>Page not found · Stepwise</title>
		<meta name="robots" content="noindex" />
	{/if}
</svelte:head>

{#if rescue}
	<main class="mx-auto w-full max-w-4xl px-4 py-10">
		<a href="/lessons" class="inline-flex min-h-11 items-center text-sm text-emerald-700 underline decoration-emerald-700/40 underline-offset-4 dark:text-emerald-400 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">All lessons</a>
		<h1 class="mt-2 text-3xl font-semibold">{rescue.entry.track.title}{#if rescue.markers.tracks.has(rescue.entry.track.id)}<span class="ml-1.5 rounded-md bg-primary px-1.5 py-0.5 align-middle text-xs font-semibold text-primary-foreground">New</span>{/if}</h1>
		<p class="mt-1 text-neutral-600 dark:text-neutral-400">{rescue.entry.track.languageVersion}</p>
		{#if progressLoaded}
			<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{finishedCount} of {rescue.entry.lessons.length} lessons finished</p>
		{/if}
		<div class="mt-8 flex flex-col gap-4">
			{#each rescue.entry.modules as mod (mod.id)}
				{@const moduleLessons = rescue.entry.lessons.filter((l) => l.moduleId === mod.id)}
				<section class="rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-5 shadow-sm">
					<a href={'/' + rescue.entry.track.id + '/' + mod.id} class="inline-flex min-h-11 items-center underline decoration-emerald-700/40 underline-offset-4 hover-link rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">
						<h2 class="text-lg font-semibold">{mod.title}</h2>
					</a>
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{mod.outcome}</p>
					{#if moduleLessons.length === 0}
						<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">No lessons in this module yet. <a href="/setup/build" class="inline-flex min-h-11 items-center font-medium text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Add a lesson with AI</a></p>
					{:else}
						<ul class="mt-3 flex flex-col gap-2">
							{#each moduleLessons as lesson (lesson.lessonId)}
								<li class="flex flex-wrap items-center gap-2 text-sm">
									<a
										href={'/learn/' + rescue.entry.track.id + '/' + lesson.lessonId}
										class="inline-flex min-h-11 items-center font-medium text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:decoration-emerald-700 dark:text-emerald-300 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{lesson.title}{#if rescue.markers.lessons.has(rescue.entry.track.id + '/' + lesson.lessonId)}<span class="ml-1.5 rounded-md bg-primary px-1.5 py-0.5 align-middle text-xs font-semibold text-primary-foreground">New</span>{/if}</a
									>
									{#if progressLoaded && isFinished(lesson.lessonId)}
										<span class="rounded-md bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Finished</span>
									{/if}
									{#if lesson.conceptId}
										<a
											href={'/concepts/' + rescue.entry.track.id + '/' + lesson.conceptId}
											class="inline-flex min-h-11 items-center text-xs text-emerald-700 underline dark:text-emerald-400 rounded-md focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">{conceptTitle(lesson.conceptId)}</a
										>
									{/if}
									<span class="text-neutral-600 dark:text-neutral-400">about {lesson.minutes} minutes</span>
								</li>
							{/each}
						</ul>
					{/if}
				</section>
			{/each}
		</div>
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
		<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">{page.error?.message ?? (page.status === 404 ? 'Track not found' : 'An unexpected error occurred.')}</p>
		<p class="mt-6 flex flex-wrap items-center gap-3">
			<Button href="/lessons" variant="default" class="min-h-11 rounded-md px-5 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">All lessons</Button>
			<Button href="/setup" variant="outline" class="min-h-11 rounded-md border-neutral-300 px-5 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-transparent dark:hover:text-inherit">Setup</Button>
		</p>
	</main>
{/if}

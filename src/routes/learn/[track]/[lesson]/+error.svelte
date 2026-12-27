<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { Button } from '#lib/components/ui/button/index.js';
	import Player from '#lib/components/player/Player.svelte';
	import { loadCompanionLesson, markLessonSeen } from '#lib/runner/contentSync';
	import type { Lesson, Module, Track } from '#lib/content/types';

	interface Rescue {
		lesson: Lesson;
		module: Module;
		track: Track;
		nextLesson: { href: string; title: string } | null;
	}

	const currentTrack = $derived(page.params.track ?? '');
	const currentLesson = $derived(page.params.lesson ?? '');
	let pendingRescue = $state<{ track: string; lesson: string; data: Rescue } | null>(null);
	const rescue = $derived(
		pendingRescue &&
			pendingRescue.track === currentTrack &&
			pendingRescue.lesson === currentLesson
			? pendingRescue.data
			: null
	);
	let activeKey = '';
	let lastStartedKey = '';
	let lastStartedRescued = false;

	function startRescue(track: string, lesson: string): void {
		pendingRescue = null;
		const key = track + ':' + lesson;
		if (!track || !lesson || (key === lastStartedKey && lastStartedRescued)) return;
		lastStartedKey = key;
		lastStartedRescued = false;
		void loadCompanionLesson(track, lesson)
			.then((found) => {
				if (
					activeKey !== key ||
					currentTrack !== track ||
					currentLesson !== lesson ||
					!found ||
					found.lesson.id !== lesson ||
					found.track.id !== track
				) {
					pendingRescue = null;
					return;
				}
				pendingRescue = { track, lesson, data: found };
				lastStartedRescued = true;
				void markLessonSeen(track, found.lesson.id).catch(() => {});
			})
			.catch(() => {});
	}

	$effect(() => {
		activeKey = currentTrack + ':' + currentLesson;
	});

	onMount(() => startRescue(currentTrack, currentLesson));
	afterNavigate(() => startRescue(currentTrack, currentLesson));

	const navTracks = $derived(
		(page.data as { navTracks?: Array<{ id: string; title: string }> } | undefined)?.navTracks ?? []
	);
	const knownTrackIds = $derived(new Set(navTracks.map((t) => t.id)));
	const trackId = $derived.by(() => {
		const id = page.params.track;
		return id && knownTrackIds.has(id) ? id : null;
	});
	const trackTitle = $derived.by(() => {
		if (!trackId) return '';
		return navTracks.find((t) => t.id === trackId)?.title ?? trackId;
	});
	const notFound = $derived(page.status === 404);
	const requestedPath = $derived(page.url.pathname);
</script>

<svelte:head>
	{#if rescue}
		<title>{rescue.lesson.title} · {rescue.track.title} · Stepwise</title>
	{:else}
		<title>{notFound ? (trackId ? 'Page not found in ' + trackTitle : 'Page not found') : 'Something went wrong'} · Stepwise</title>
		<meta name="robots" content="noindex" />
	{/if}
</svelte:head>

{#if rescue}
	<main class="min-w-0">
		{#key rescue.track.id + ':' + rescue.lesson.id}
			<Player
				lesson={rescue.lesson}
				trackId={rescue.track.id}
				trackTitle={rescue.track.title}
				moduleTitle={rescue.module.title}
				moduleHref="/lessons"
				nextLesson={rescue.nextLesson}
				nextConcept={null}
			/>
		{/key}
	</main>
{:else}
	<main class="mx-auto w-full max-w-4xl px-4 pt-6 pb-16">
		<h1 class="text-3xl font-semibold">
			{#if notFound}
				{trackId ? 'Page not found in ' + trackTitle : 'Page not found'}
			{:else}
				Something went wrong
			{/if}
		</h1>
		{#if notFound}
			<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
				We could not find <span class="font-medium break-all text-neutral-900 dark:text-neutral-100">{requestedPath}</span>. It may have moved or never existed.
			</p>
		{:else}
			<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">{page.error?.message ?? 'An unexpected error occurred.'}</p>
		{/if}
		<p class="mt-6 flex flex-wrap items-center gap-3">
			{#if trackId}
				<Button href={'/' + trackId} variant="default" class="min-h-11 rounded-md px-5 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">Browse {trackTitle} lessons</Button>
			{/if}
			<Button href="/#curriculum" variant="outline" class="min-h-11 rounded-md border-neutral-300 px-5 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-transparent dark:hover:text-inherit">All tracks</Button>
			<Button href="/setup" variant="outline" class="min-h-11 rounded-md border-neutral-300 px-5 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-transparent dark:hover:text-inherit">Setup</Button>
		</p>
	</main>
{/if}

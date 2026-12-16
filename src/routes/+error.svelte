<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '../lib/components/ui/button/index.js';

	const segments = $derived(page.url.pathname.split('/').filter(Boolean));
	const navTracks = $derived(
		(page.data as { navTracks?: Array<{ id: string; title: string }> } | undefined)?.navTracks ?? []
	);
	const knownTrackIds = $derived(new Set(navTracks.map((t) => t.id)));

	// Only a path that really belongs to a track gets track-specific copy.
	// /rust/nope is a track path; /nope and /settings are not.
	const reserved = new Set([
		'setup',
		'about',
		'dashboard',
		'api',
		'content-files',
		'lesson-types',
		'guide',
		'downloads',
		'prompts'
	]);
	const trackId = $derived.by(() => {
		const [first, second] = segments;
		if (!first) return null;
		if (first === 'learn' || first === 'preview' || first === 'concepts') {
			return second && knownTrackIds.has(second) ? second : null;
		}
		if (reserved.has(first)) return null;
		// Track-specific copy only for a track that really exists: an unknown
		// first segment would render a link that 404s again.
		return knownTrackIds.has(first) ? first : null;
	});
	const trackTitle = $derived.by(() => {
		if (!trackId) return '';
		const match = navTracks.find((t) => t.id === trackId);
		if (match) return match.title;
		return trackId.charAt(0).toUpperCase() + trackId.slice(1);
	});
	const notFound = $derived(page.status === 404);
	const requestedPath = $derived(page.url.pathname);
</script>

<svelte:head>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="mx-auto w-full max-w-3xl px-4 pt-6 pb-16">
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
			<Button href={'/' + trackId} variant="default" class="min-h-11 rounded-lg bg-neutral-900 px-5 py-2 font-medium text-white hover:bg-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-100">Browse {trackTitle} lessons</Button>
		{/if}
		<Button href="/#curriculum" variant="outline" class="min-h-11 rounded-lg border-neutral-300 px-5 py-2 font-medium hover:bg-transparent hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-transparent dark:hover:bg-transparent dark:hover:text-inherit">All tracks</Button>
		<Button href="/setup" variant="outline" class="min-h-11 rounded-lg border-neutral-300 px-5 py-2 font-medium hover:bg-transparent hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-transparent dark:hover:bg-transparent dark:hover:text-inherit">Setup</Button>
	</p>
</main>

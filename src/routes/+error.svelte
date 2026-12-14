<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '../lib/components/ui/button/index.js';

	const segments = $derived(page.url.pathname.split('/').filter(Boolean));
	const trackId = $derived.by(() => {
		const [first, second] = segments;
		if (!first) return null;
		if (first === 'learn' || first === 'preview' || first === 'concepts') {
			return second ?? null;
		}
		const reserved = ['setup', 'about', 'dashboard', 'api', 'content-files'];
		if (segments.length >= 2 && !reserved.includes(first)) return first;
		return null;
	});
	const trackTitle = $derived.by(() => {
		if (!trackId) return '';
		const navTracks = (
			page.data as { navTracks?: Array<{ id: string; title: string }> } | undefined
		)?.navTracks;
		const match = navTracks?.find((t) => t.id === trackId);
		if (match) return match.title;
		return trackId.charAt(0).toUpperCase() + trackId.slice(1);
	});
</script>

<main class="mx-auto w-full max-w-3xl px-4 py-10">
	<h1 class="text-3xl font-semibold">Something went wrong</h1>
	<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">{page.error?.message ?? 'An unexpected error occurred.'}</p>
	<p class="mt-6 flex flex-wrap items-center gap-3">
		{#if trackId}
			<Button href={'/' + trackId} variant="default" class="min-h-11 rounded-lg bg-neutral-900 px-5 py-2 font-medium text-white hover:bg-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-100">Browse {trackTitle} lessons</Button>
		{/if}
		<Button href="/" variant="outline" class="min-h-11 rounded-lg border-neutral-300 px-5 py-2 font-medium hover:bg-transparent hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-transparent dark:hover:bg-transparent dark:hover:text-inherit">All tracks</Button>
		<Button href="/setup" variant="outline" class="min-h-11 rounded-lg border-neutral-300 px-5 py-2 font-medium hover:bg-transparent hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-transparent dark:hover:bg-transparent dark:hover:text-inherit">Setup</Button>
	</p>
</main>

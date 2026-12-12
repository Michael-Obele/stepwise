<script lang="ts">
	import './layout.css';
	import { onMount } from 'svelte';
	import favicon from '../lib/assets/favicon.svg';
	import { page } from '$app/state';
	import SiteNav from '../lib/components/landing/SiteNav.svelte';
	import { getReducedMotion } from '../lib/progress/store';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	// Player and preview screens have their own lesson chrome (the header
	// in Player.svelte). The site nav must never render above them.
	const isPlayerRoute = $derived(/^\/(learn|preview)(\/|$)/.test(page.url.pathname));

	// Reduced-motion override lives in IndexedDB (settings store). Apply it on
	// mount so every page honours it; layout.css handles the system default.
	onMount(async () => {
		try {
			const motion = await getReducedMotion();
			if (motion) document.documentElement.dataset.motion = motion;
		} catch {
			// IndexedDB unavailable: the media-query default in layout.css still applies.
		}
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	<meta name="theme-color" media="(prefers-color-scheme: light)" content="#faf8f3" />
	<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#071613" />
</svelte:head>

{#if !isPlayerRoute}
	<a href="#main-content" class="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-emerald-900 focus:shadow focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:focus:bg-pine-900 dark:focus:text-emerald-200">Skip to main content</a>
	<SiteNav tracks={data.navTracks} />
{/if}

<div id="main-content" tabindex="-1" class="focus:outline-none">
	{@render children()}
</div>

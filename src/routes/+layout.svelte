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
</svelte:head>

{#if !isPlayerRoute}
	<SiteNav tracks={data.navTracks} />
{/if}

{@render children()}

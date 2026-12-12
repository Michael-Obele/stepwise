<script lang="ts">
	import './layout.css';
	import { onMount } from 'svelte';
	import favicon from '../lib/assets/favicon.svg';
	import { getReducedMotion } from '../lib/progress/store';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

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

{@render children()}

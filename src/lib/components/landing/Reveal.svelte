<script lang="ts">
	import { onMount } from 'svelte';
	import type { Snippet } from 'svelte';
	import { ensureReducedMotion, reducedMotion } from './reducedMotion.svelte.js';

	// Adapted pattern from sv-animations "Blur Fade" (Magic UI):
	// https://sv-animations.vercel.app/magic/docs/components/blur-fade
	// Registry source: https://sv-animations.vercel.app/r/blur-fade.json
	// The registry version uses motion-sv variants. This copy keeps the same
	// once-on-view fade, small rise and light blur with a CSS transition.
	// The transition duration is forced near zero by layout.css when reduced
	// motion applies (media query or html[data-motion='reduce']), so no
	// second motion system is introduced. Nothing loops.
	let {
		children,
		class: className = '',
		delay = 0
	}: { children: Snippet; class?: string; delay?: number } = $props();

	let node = $state<HTMLElement | null>(null);
	let seen = $state(false);
	const reduced = $derived(reducedMotion() ?? false);

	onMount(() => {
		ensureReducedMotion();
		if (
			!node ||
			typeof IntersectionObserver === 'undefined' ||
			reducedMotion() === true
		) {
			seen = true;
			return;
		}
		// Already in the viewport at mount (above the fold): show it on this
		// first frame instead of waiting for the observer's first callback.
		const rect = node.getBoundingClientRect();
		if (rect.top < window.innerHeight && rect.bottom > 0) {
			seen = true;
			return;
		}
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					seen = true;
					observer.disconnect();
				}
			},
			{ threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
		);
		observer.observe(node);
		return () => observer.disconnect();
	});
</script>

<div
	bind:this={node}
	style="transition-delay: {delay}ms"
	class="{reduced ? '' : 'transition-[opacity,transform,filter] duration-[400ms] ease-out'} {seen || reduced
		? 'translate-y-0 opacity-100 blur-none'
		: 'translate-y-2 opacity-0 blur-[2px]'} {className}"
>
	{@render children()}
</div>
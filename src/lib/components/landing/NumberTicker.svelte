<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { ensureReducedMotion, reducedMotion } from './reducedMotion.svelte.js';

	// Adapted pattern from sv-animations "Number Ticker" (Magic UI):
	// https://sv-animations.vercel.app/magic/docs/components/number-ticker
	// Registry source: https://sv-animations.vercel.app/r/number-ticker.json
	// The registry version uses motion-sv useInView and a spring simulation.
	// This copy keeps the same once-on-view count-up behaviour with a plain
	// IntersectionObserver and an ease-out rAF tween, so it needs no extra
	// dependencies and can honour the app reduced-motion setting in layout.css.
	let { value, duration = 900 }: { value: number; duration?: number } = $props();

	let node = $state<HTMLElement | null>(null);
	let display = $state(untrack(() => value));
	let started = false;
	let rafId: number | undefined;

	// If reduced motion switches on mid-count, jump straight to the final value.
	$effect(() => {
		if (reducedMotion() === true && started) {
			if (rafId !== undefined) cancelAnimationFrame(rafId);
			rafId = undefined;
			display = value;
		}
	});

	function run() {
		if (started) return;
		started = true;
		if (reducedMotion() === true) {
			display = value;
			return;
		}
		const start = performance.now();
		const tick = (now: number) => {
			if (reducedMotion() === true) {
				display = value;
				return;
			}
			const t = Math.min(1, (now - start) / duration);
			const eased = 1 - Math.pow(1 - t, 3);
			display = Math.round(value * eased);
			if (t < 1) rafId = requestAnimationFrame(tick);
			else display = value;
		};
		rafId = requestAnimationFrame(tick);
	}

	onMount(() => {
		ensureReducedMotion();
		if (!node || typeof IntersectionObserver === 'undefined') return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					run();
					observer.disconnect();
				}
			},
			{ threshold: 0.4 }
		);
		observer.observe(node);
		return () => observer.disconnect();
	});
</script>

<span bind:this={node}>
	<span class="sr-only">{value}</span>
	<span aria-hidden="true">{display}</span>
</span>
<script lang="ts">
	import { onMount } from 'svelte';
	import { cn } from '#lib/utils.js';

	type Section = { id: string; label: string };
	let { sections, label }: { sections: Section[]; label: string } = $props();

	// Active pill pairs with aria-current="true" (never colour alone).
	// Light emerald-800 on emerald-50 is 7.29:1, dark emerald-200 on
	// pine-800 #1d3a2f is 9.64:1.
	const ACTIVE_PILL =
		'rounded-md bg-emerald-50 font-medium text-emerald-800 hover:bg-emerald-50 hover:text-emerald-800 dark:bg-pine-800 dark:text-emerald-200 dark:hover:bg-pine-800 dark:hover:text-emerald-200';
	const PILL =
		'inline-flex min-h-11 shrink-0 items-center rounded-md px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100';

	let active = $state<string | null>(null);

	// Scroll-spy for this page's pill row. The sticky SiteNav is 56px
	// (top-14 offset below) plus this subnav row (py-2 around min-h-11
	// links, about 61px), so the 1px activation line sits at 120-121px,
	// just under both bars.
	$effect(() => {
		const onEntries: IntersectionObserverCallback = (entries) => {
			// Only a section crossing the line reports isIntersecting.
			// Exits are ignored, so the last active section stays
			// highlighted across gaps between sections. If several
			// intersect in one callback, the one with the greatest top
			// at or above the line (120px) wins, else the first.
			const intersecting = entries.filter((entry) => entry.isIntersecting);
			if (intersecting.length === 0) return;
			const byTopDesc = [...intersecting].sort(
				(a, b) => b.boundingClientRect.top - a.boundingClientRect.top
			);
			const winner =
				byTopDesc.find((entry) => entry.boundingClientRect.top <= 120) ?? intersecting[0];
			if (winner) active = winner.target.id;
		};
		// CSS calc inside rootMargin is not reliably accepted, so build
		// the 1px band (120..121px) in plain pixels from the current
		// viewport height, and recreate the observer on resize.
		let observer: IntersectionObserver | undefined;
		const start = () => {
			observer?.disconnect();
			const margin = `-120px 0px ${-(window.innerHeight - 120 - 1)}px 0px`;
			observer = new IntersectionObserver(onEntries, { rootMargin: margin, threshold: 0 });
			for (const section of sections) {
				const el = document.getElementById(section.id);
				if (el) observer.observe(el);
			}
		};
		start();
		window.addEventListener('resize', start);
		return () => {
			window.removeEventListener('resize', start);
			observer?.disconnect();
		};
	});

	// Deep links land before the observer can see them (a section at
	// scroll-mt-32 rests just below the 120px line), and a hash-only change
	// never remounts the page, so sync the pill from the hash directly.
	onMount(() => {
		const sync = () => {
			const hash = window.location.hash.replace(/^#/, '');
			const match = sections.find((section) => section.id === hash);
			// No hash (or one from another page): fall back to the first
			// section this page really renders, so a pill is always current.
			active =
				match?.id ??
				sections.find((section) => document.getElementById(section.id))?.id ??
				null;
		};
		sync();
		window.addEventListener('hashchange', sync);
		return () => window.removeEventListener('hashchange', sync);
	});
</script>

<div
	class="sticky top-14 z-30 min-w-0 max-w-full border-b border-neutral-200 bg-white/80 backdrop-blur dark:border-pine-800 dark:bg-pine-950/80"
>
	<nav aria-label={label} class="mx-auto flex w-full max-w-4xl min-w-0 flex-nowrap items-center gap-1 overflow-x-auto px-4 py-2 md:flex-wrap md:overflow-visible">
		{#each sections as section (section.id)}
			<a
				href={'#' + section.id}
				aria-current={active === section.id ? 'true' : undefined}
				onclick={() => (active = section.id)}
				class={cn(PILL, active === section.id && ACTIVE_PILL)}
			>{section.label}</a>
		{/each}
	</nav>
</div>

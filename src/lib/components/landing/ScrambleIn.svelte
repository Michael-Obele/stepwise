<script lang="ts">
	import { onMount } from 'svelte';
	import { ScrambleIn as CliScrambleIn } from '#lib/components/fancy/scramble-in/index.js';
	import { ensureReducedMotion, reducedMotion } from './reducedMotion.svelte.js';

	// CLI-installed component, not a hand copy:
	// bunx shadcn-svelte@latest add https://sv-animations.vercel.app/f/scramble-in.json
	// Source: https://sv-animations.vercel.app/fancy/scramble-in
	// The installed component auto-starts on mount, so this wrapper mounts it
	// only once the heading scrolls into view. Under reduced motion (system
	// setting or the app data-motion override) the final text renders plain
	// and no scramble runs. Nothing loops after it settles.
	let {
		text,
		class: className = '',
		scrambledClass = 'text-emerald-700/70 dark:text-emerald-300/70',
		scrambleSpeed = 28,
		scrambledLetterCount = 3
	}: {
		text: string;
		class?: string;
		scrambledClass?: string;
		scrambleSpeed?: number;
		scrambledLetterCount?: number;
	} = $props();

	let node = $state<HTMLElement | null>(null);
	let seen = $state(false);
	const reduced = $derived(reducedMotion() ?? false);

	onMount(() => {
		ensureReducedMotion();
		if (reducedMotion() === true || !node || typeof IntersectionObserver === 'undefined') {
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
			{ threshold: 0.4 }
		);
		observer.observe(node);
		return () => observer.disconnect();
	});
</script>

<span bind:this={node}>
	{#if reduced}
		<span class={className}>{text}</span>
	{:else if seen}
		<CliScrambleIn {text} autoStart {scrambleSpeed} {scrambledLetterCount} class={className} {scrambledClass} />
	{:else}
		<span class="sr-only">{text}</span>
		<span aria-hidden="true" class="inline-block whitespace-pre-wrap">{text}</span>
	{/if}
</span>

<script lang="ts">
	import { onMount } from "svelte";
	import { Marquee } from "#lib/components/spell/marquee/index.js";
	import { ensureReducedMotion, reducedMotion } from "./reducedMotion.svelte.js";

	// Spell Marquee (sv-animations): https://sv-animations.vercel.app/spell/marquee
	// Registry: https://sv-animations.vercel.app/s/marquee.json (dependencies: none)
	// The installed component has no reduced-motion handling, so this wrapper
	// renders a static strip while motion is undecided and whenever the system
	// media query or html[data-motion="reduce"] asks for less motion. Both
	// branches reserve the same h-12 height, so there is no layout shift.
	let { items }: { items: string[] } = $props();

	const reduced = $derived(reducedMotion() ?? true);
	const repeated = $derived([...items, ...items, ...items, ...items]);

	onMount(() => {
		ensureReducedMotion();
	});
</script>

<div class="w-full border-b border-neutral-200/80 dark:border-pine-800/80">
	<div class="flex h-12 items-center justify-center overflow-hidden">
		{#if reduced}
			<div class="flex items-center whitespace-nowrap">
				{#each items as item (item)}
					<span
						class="flex items-center text-sm font-medium text-neutral-600 dark:text-neutral-300"
					>
						<span class="mx-3 sm:mx-4">{item}</span>
						<span
							aria-hidden="true"
							class="text-emerald-700 dark:text-emerald-400">·</span
						>
					</span>
				{/each}
			</div>
		{:else}
			<Marquee pauseOnHover duration={40} fadeAmount={8} class="items-center">
				{#each repeated as item, i (i)}
					<span
						aria-hidden={i >= items.length ? true : undefined}
						class="flex items-center text-sm font-medium text-neutral-600 dark:text-neutral-300"
					>
						<span class="mx-3 sm:mx-4">{item}</span>
						<span
							aria-hidden="true"
							class="text-emerald-700 dark:text-emerald-400">·</span
						>
					</span>
				{/each}
			</Marquee>
		{/if}
	</div>
</div>

<style>
	@media (prefers-reduced-motion: reduce) {
		:global(.spell-marquee__scroller) {
			animation: none !important;
		}
	}
	:global(html[data-motion="reduce"] .spell-marquee__scroller) {
		animation: none !important;
	}
</style>

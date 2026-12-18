<script lang="ts">
	import { onMount } from 'svelte';
	import { PixelTrail } from '#lib/components/fancy/pixel-trail/index.js';
	import { ensureReducedMotion, reducedMotion } from './reducedMotion.svelte.js';

	// CLI-installed Pixel Trail, used only as a gated overlay on the static
	// pixel row below:
	// bunx shadcn-svelte@latest add https://sv-animations.vercel.app/f/pixel-trail.json
	// Source: https://sv-animations.vercel.app/fancy/pixel-trail
	// The trail mounts only with a fine pointer and no reduced motion (system
	// setting or the app data-motion override). The static SVG row underneath
	// is the touch and reduced-motion fallback, and the strip itself carries
	// no meaning.
let { tracks }: { tracks: Array<{ id: string; title: string }> } = $props();

	let pointerFine = $state(false);
	const trailOn = $derived(pointerFine && reducedMotion() === false);

	onMount(() => {
		ensureReducedMotion();
		try {
			pointerFine = window.matchMedia('(pointer: fine)').matches;
		} catch {
			pointerFine = false;
		}
	});

	const year = new Date().getFullYear();
	const tones = ['#047857', '#10b981', '#065f46', '#34d399', '#0c231c', '#d97706'];
	const pixels = Array.from({ length: 72 }, (_, i) => tones[(i * 5 + Math.floor(i / 9)) % tones.length]);
</script>

<footer class="border-t border-neutral-200 dark:border-pine-800">
	<div class="relative h-3 overflow-hidden" aria-hidden="true">
		<svg aria-hidden="true" viewBox="0 0 720 12" preserveAspectRatio="none" class="absolute inset-0 block h-full w-full">
			{#each pixels as tone, i (i)}
				<rect x={i * 10} y="0" width="10" height="12" fill={tone} />
			{/each}
		</svg>
		{#if trailOn}
			<PixelTrail pixelSize={10} fadeDuration={600} pixelClass="bg-emerald-300/70" />
		{/if}
	</div>

	<div class="mx-auto w-full max-w-6xl px-4 pt-10 pb-8">
		<p class="text-4xl font-semibold tracking-tight sm:text-5xl">Stepwise</p>
		<p class="mt-2 max-w-xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
			Learn a language by predicting what code does, then running it on your machine with the companion or a local copy; a deployed copy without the companion cannot run code steps.
		</p>

		<div class="mt-10 grid gap-8 sm:grid-cols-3">
			<nav aria-label="Learn">
				<h2 class="text-xs font-bold tracking-widest text-emerald-800 uppercase dark:text-emerald-300">Learn</h2>
				<ul class="mt-3 flex flex-col gap-1">
					{#each tracks as track (track.id)}
						<li>
							<a
								href={'/' + track.id}
								class="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-neutral-700 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-300 dark:hover:text-emerald-300"
							>Learn {track.title}</a
							>
						</li>
					{/each}
					<li>
						<a
							href="/#any-language"
							class="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-neutral-700 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-300 dark:hover:text-emerald-300"
						>Any language pack</a
						>
					</li>
				</ul>
			</nav>

			<nav aria-label="Resources">
				<h2 class="text-xs font-bold tracking-widest text-emerald-800 uppercase dark:text-emerald-300">Resources</h2>
				<ul class="mt-3 flex flex-col gap-1">
					<li>
						<a href="/setup" class="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-neutral-700 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-300 dark:hover:text-emerald-300">Setup</a>
					</li>
					<li>
						<a href="/lesson-types" class="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-neutral-700 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-300 dark:hover:text-emerald-300">Lesson types</a>
					</li>
					<li>
						<a href="/dashboard" class="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-neutral-700 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-300 dark:hover:text-emerald-300">Dashboard</a>
					</li>
					<li>
						<a href="/about" class="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-neutral-700 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-300 dark:hover:text-emerald-300">About</a>
					</li>
					<li>
						<a href="https://github.com/Michael-Obele/stepwise" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-neutral-700 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-300 dark:hover:text-emerald-300">GitHub repo</a>
					</li>
				</ul>
			</nav>

			<nav aria-label="Downloads">
				<h2 class="text-xs font-bold tracking-widest text-emerald-800 uppercase dark:text-emerald-300">Downloads</h2>
				<ul class="mt-3 flex flex-col gap-1">
					<li>
						<a href="/downloads/stepwise-companion.mjs" download class="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-neutral-700 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-300 dark:hover:text-emerald-300">Companion file</a>
					</li>
					<li>
						<a href="/build-curriculum-skill.md" download class="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-neutral-700 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-300 dark:hover:text-emerald-300">Build curriculum skill</a>
					</li>
					<li>
						<a href="/prompts/build-stepwise-pack.md" download class="inline-flex min-h-11 items-center rounded-md px-2 text-sm text-neutral-700 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-300 dark:hover:text-emerald-300">Build a pack prompt</a>
					</li>
				</ul>
			</nav>
		</div>

		<div class="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-neutral-200 pt-5 text-sm text-neutral-600 dark:border-pine-800 dark:text-neutral-400">
			<p>Progress stays in your browser. With the companion or a local copy, code runs on your machine; a deployed copy without the companion cannot run code steps.</p>
			<p class="sm:ml-auto">Copyright {year} Stepwise contributors.</p>
		</div>
	</div>
</footer>

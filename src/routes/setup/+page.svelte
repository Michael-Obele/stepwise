<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import { resolveMovedTarget } from './hashMap';

	function redirectMovedHash(): void {
		const target = resolveMovedTarget(window.location.hash);
		if (target) void goto(target, { replaceState: true });
	}

	onMount(() => {
		redirectMovedHash();
		window.addEventListener('hashchange', redirectMovedHash);
		return () => window.removeEventListener('hashchange', redirectMovedHash);
	});
</script>

<svelte:head>
	<title>Setup: Stepwise</title>
	<meta
		name="description"
		content="Read lessons now, then set up only what you need: running code, building lessons, or progress and help."
	/>
</svelte:head>

<main class="mx-auto w-full max-w-3xl px-4 py-10">
	<h1 class="text-3xl font-semibold tracking-tight sm:text-4xl">Setup</h1>
	<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
		Read lessons now. Install something only when you want code to run.
	</p>

	<section id="start" aria-labelledby="read-heading" class="mt-12 scroll-mt-32">
		<h2 id="read-heading" class="mt-2 text-2xl font-semibold">Read a lesson</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Start reading. Nothing to install. Most steps finish in the browser. Run and edit steps need a setup only when you want code to run or check.
		</p>
		<p class="mt-4">
			<a href="/#curriculum" class="inline-flex min-h-11 items-center rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900">Browse all lessons</a>
		</p>
	</section>

	<nav aria-label="Setup tasks" class="mt-12 border-t border-neutral-200 dark:border-pine-800">
		<a href="/setup/run" class="group flex min-h-11 items-center gap-4 border-b border-neutral-200 py-4 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">
			<span class="min-w-0 flex-1">
				<span class="block font-medium transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300">Run code on your machine</span>
				<span class="mt-0.5 block text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Companion, local app, or manual folders, plus toolchains.</span>
			</span>
			<ArrowRight class="size-5 shrink-0 text-neutral-400 transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300" aria-hidden="true" />
		</a>
		<a href="/setup/build" class="group flex min-h-11 items-center gap-4 border-b border-neutral-200 py-4 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">
			<span class="min-w-0 flex-1">
				<span class="block font-medium transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300">Build your own lessons</span>
				<span class="mt-0.5 block text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Ask an AI for a lesson JSON, paste it, import packs, download the prompt.</span>
			</span>
			<ArrowRight class="size-5 shrink-0 text-neutral-400 transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300" aria-hidden="true" />
		</a>
		<a href="/setup/help" class="group flex min-h-11 items-center gap-4 border-b border-neutral-200 py-4 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">
			<span class="min-w-0 flex-1">
				<span class="block font-medium transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300">Progress and help</span>
				<span class="mt-0.5 block text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Where progress lives, export and import, troubleshooting.</span>
			</span>
			<ArrowRight class="size-5 shrink-0 text-neutral-400 transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300" aria-hidden="true" />
		</a>
	</nav>
</main>

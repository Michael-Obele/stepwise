<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import {
		companionStatus,
		companionStatusDotClass,
		companionStatusPhrase,
		ensureCompanionStatusPolling,
	} from "#lib/runner/companionStatus.svelte";
	import { Button } from "#lib/components/ui/button/index.js";
	import { resolveMovedTarget } from './hashMap';

	const statusPhrase = $derived(companionStatusPhrase(companionStatus.kind));

	function redirectMovedHash(): void {
		const target = resolveMovedTarget(window.location.hash);
		if (target) void goto(target, { replaceState: true });
	}

	onMount(() => {
		ensureCompanionStatusPolling();
		redirectMovedHash();
		window.addEventListener('hashchange', redirectMovedHash);
		return () => window.removeEventListener('hashchange', redirectMovedHash);
	});
</script>

<svelte:head>
	<title>Setup: Stepwise</title>
	<meta
		name="description"
		content="Read every lesson with nothing installed. Optionally run code on your machine, build your own lessons with AI, or manage progress and help."
	/>
</svelte:head>

<main class="mx-auto w-full max-w-4xl px-4 py-10">
	<h1 class="text-3xl font-semibold tracking-tight sm:text-4xl">Setup</h1>
	<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
		Most of Stepwise works with nothing installed. Set up only the extras you
		want, in any order.
	</p>
	<p class="mt-3 flex items-start gap-x-2 leading-relaxed">
		<span
			aria-hidden="true"
			class={`mt-2 size-2.5 shrink-0 rounded-full ${companionStatusDotClass(companionStatus.kind)}`}
		></span>
		<span class="min-w-0 flex-1"
			>Code running on your machine: {statusPhrase}{statusPhrase.endsWith('.') || statusPhrase.endsWith('…') ? '' : '.'}
			<a
				href="/setup/run"
				class="inline-flex min-h-11 items-center rounded-md font-medium text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
				>Open Run code setup</a
			></span
		>
	</p>

	<section id="start" aria-labelledby="read-lessons-heading" class="mt-10 scroll-mt-32">
		<div class="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm dark:border-pine-800 dark:bg-pine-900">
			<div class="flex items-center gap-3">
				<span class="inline-flex shrink-0 items-center rounded-md border border-neutral-300 bg-neutral-100 px-1.5 py-0.5 text-xs font-semibold text-neutral-800 dark:border-pine-700 dark:bg-pine-800 dark:text-neutral-100">1</span>
				<h2 id="read-lessons-heading" class="text-xl font-semibold">Read lessons now</h2>
			</div>
			<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
				Every reading step works in your browser. Pick a language and start; you can finish most lessons without installing anything.
			</p>
			<Button href="/lessons" class="mt-5 min-h-11">Browse all lessons</Button>
			<p class="mt-3 text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
				Run-code and write-code steps will ask for setup only when you reach them.
			</p>
		</div>
	</section>

	<nav aria-label="Setup tasks" class="mt-4 flex flex-col gap-4">
		<a href="/setup/build" class="group block min-h-11 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900">
			<span class="flex items-start gap-3">
				<span class="mt-0.5 inline-flex shrink-0 items-center rounded-md border border-neutral-300 bg-neutral-100 px-1.5 py-0.5 text-xs font-semibold text-neutral-800 dark:border-pine-700 dark:bg-pine-800 dark:text-neutral-100">2</span>
				<span class="min-w-0 flex-1">
					<span class="block text-xl font-semibold transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300">Build your own lessons</span>
					<span class="mt-1 block leading-relaxed">Add a new lesson, module, or whole language with any AI.</span>
					<span class="mt-1 block text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">Copy the prompt, paste the AI reply here, done. No files to upload.</span>
				</span>
				<ArrowRight class="mt-1 size-5 shrink-0 text-neutral-400 transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300" aria-hidden="true" />
			</span>
		</a>
		<a href="/setup/run" class="group block min-h-11 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900">
			<span class="flex items-start gap-3">
				<span class="mt-0.5 inline-flex shrink-0 items-center rounded-md border border-neutral-300 bg-neutral-100 px-1.5 py-0.5 text-xs font-semibold text-neutral-800 dark:border-pine-700 dark:bg-pine-800 dark:text-neutral-100">3</span>
				<span class="min-w-0 flex-1">
					<span class="block text-xl font-semibold transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300">Run code on your machine</span>
					<span class="mt-1 block leading-relaxed">Let lessons run and check code on this computer.</span>
					<span class="mt-1 block text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">Connect the companion or use the local app. Reading steps never need this.</span>
				</span>
				<ArrowRight class="mt-1 size-5 shrink-0 text-neutral-400 transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300" aria-hidden="true" />
			</span>
		</a>
		<a href="/setup/help" class="group block min-h-11 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900">
			<span class="flex items-start gap-3">
				<span class="mt-0.5 inline-flex shrink-0 items-center rounded-md border border-neutral-300 bg-neutral-100 px-1.5 py-0.5 text-xs font-semibold text-neutral-800 dark:border-pine-700 dark:bg-pine-800 dark:text-neutral-100">4</span>
				<span class="min-w-0 flex-1">
					<span class="block text-xl font-semibold transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300">Progress and help</span>
					<span class="mt-1 block leading-relaxed">See where your progress is saved, move it between devices, or fix a problem.</span>
					<span class="mt-1 block text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">Export and import progress, plus troubleshooting.</span>
				</span>
				<ArrowRight class="mt-1 size-5 shrink-0 text-neutral-400 transition-colors group-hover:text-emerald-800 dark:group-hover:text-emerald-300" aria-hidden="true" />
			</span>
		</a>
	</nav>

	<p class="mt-8 text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
		Not sure? Start with Read lessons above. You can come back here any time
		from Setup in the top menu.
	</p>
</main>

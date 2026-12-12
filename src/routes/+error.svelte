<script lang="ts">
	import { page } from '$app/state';
</script>

<main class="mx-auto w-full max-w-3xl px-4 py-10">
	<h1 class="text-3xl font-semibold">Something went wrong</h1>
	<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">{page.error?.message ?? 'An unexpected error occurred.'}</p>
	<p class="mt-6 flex flex-wrap items-center gap-3">
		<a href="/" class="inline-flex min-h-11 items-center rounded-lg bg-neutral-900 px-5 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900">Home</a>
		<a href="/guide" class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-5 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Guide</a>
	</p>
</main>

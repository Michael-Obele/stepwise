<script lang="ts">
	import Player from '../../../../lib/components/player/Player.svelte';
	import type { PageProps } from './$types';
	import type { Lesson } from '../../../../lib/content/types';
	let { data }: PageProps = $props();
	const renderableLesson = $derived.by(() => {
		const candidate = data.lesson as Lesson | null;
		if (candidate && Array.isArray(candidate.steps) && candidate.steps.length > 0) return candidate;
		return null;
	});
</script>

<svelte:head>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto w-full max-w-3xl px-4 pt-4">
	<div class="flex flex-wrap items-center gap-2">
		<span class="rounded-full bg-amber-300 px-3 py-1 text-xs font-bold tracking-wide text-amber-950 uppercase">Draft</span>
		<span class="text-sm text-neutral-600 dark:text-neutral-400">Preview · {data.trackId} / {data.lessonId}</span>
	</div>

	<section aria-label="Draft warnings" class="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
		<p class="font-semibold">Validation warnings ({data.warnings.length})</p>
		<p class="mt-1 text-sm">These preview checks cover lesson structure, step sequence, and references (concepts, prerequisites, and next concepts). They do not compile or run the code; compile proof comes from <span class="font-mono">bun run content:check</span> in a local copy.</p>
		{#if data.warnings.length === 0}
			<p class="mt-1 text-sm">No warnings. This draft passes the lesson schema and the preview structure, sequence, and reference checks.</p>
		{:else}
			<ul class="mt-2 list-disc space-y-1 pl-5 text-sm">
				{#each data.warnings as warning}<li>{warning}</li>{/each}
			</ul>
		{/if}
	</section>
</div>

{#if renderableLesson}
	<Player
		lesson={renderableLesson}
		trackId={data.trackId}
		trackTitle={data.trackTitle}
		moduleTitle={data.moduleTitle}
		moduleHref={data.moduleId ? '/' + data.trackId + '/' + data.moduleId : '/'}
		nextLesson={data.nextLesson}
		recordProgress={false}
	/>
{:else}
	<p class="mx-auto mt-6 w-full max-w-3xl px-4 text-sm text-neutral-700 dark:text-neutral-300">
		This draft cannot be rendered yet because its steps are missing or not a list. Fix the warnings above, then reload.
	</p>
{/if}

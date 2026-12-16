<script lang="ts">
	import Player from '../../../../lib/components/player/Player.svelte';
	import type { PageProps } from './$types';
	import type { Lesson } from '../../../../lib/content/types';
	import { buildFixPrompt } from '../../../../lib/content/fixprompt';
	import { Button } from '../../../../lib/components/ui/button/index.js';
	let { data }: PageProps = $props();
	const renderableLesson = $derived.by(() => {
		const candidate = data.lesson as Lesson | null;
		if (candidate && Array.isArray(candidate.steps) && candidate.steps.length > 0) return candidate;
		return null;
	});
	const firstStepSnippet = $derived.by(() => {
		for (const s of renderableLesson?.steps ?? []) {
			if ('code' in s && typeof s.code === 'string' && s.code.trim().length > 0) return s.type + ': ' + s.code;
			if ('starter' in s && typeof s.starter === 'string' && s.starter.trim().length > 0) return s.type + ': ' + s.starter;
		}
		return '';
	});
	const previewFixPrompt = $derived.by(() => {
		if (data.warnings.length === 0) return '';
		return buildFixPrompt({
			title: renderableLesson?.title ?? data.lessonId,
			trackId: data.trackId,
			stepType: 'preview warnings',
			code: firstStepSnippet,
			errorText: data.warnings.join('\n'),
			lessonUrl: '/preview/' + data.trackId + '/' + data.lessonId
		});
	});
	let fixCopied = $state(false);
	let fixCopyFailed = $state(false);
	async function copyFixPrompt() {
		try {
			await navigator.clipboard.writeText(previewFixPrompt);
			fixCopied = true;
			fixCopyFailed = false;
		} catch {
			fixCopied = false;
			fixCopyFailed = true;
		}
	}
</script>

<svelte:head>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="preview-page">
	<div class="mx-auto w-full max-w-3xl px-4 pt-4">
	<div class="flex flex-wrap items-center gap-2">
		<span class="rounded-full bg-amber-300 px-3 py-1 text-xs font-bold tracking-wide text-amber-950 uppercase">Draft</span>
		<span class="text-sm text-neutral-600 dark:text-neutral-400">Preview · {data.trackId} / {data.lessonId}</span>
	</div>
	<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Preview for authors. Learners: <a href={'/learn/' + data.trackId + '/' + data.lessonId} class="font-medium text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">open the published lesson</a> instead.</p>

	{#if data.warnings.length === 0}
		<p class="mt-4 text-sm text-neutral-600 dark:text-neutral-400">No warnings.</p>
	{:else}
		<section aria-label="Draft warnings" class="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
			<p class="font-semibold">Validation warnings ({data.warnings.length})</p>
			<p class="mt-1 text-sm">These preview checks cover lesson structure, step sequence, and references (concepts, prerequisites, and next concepts). They do not compile or run the code; compile proof comes from <span class="font-mono">bun run content:check</span> in a local copy.</p>
			<ul class="mt-2 list-disc space-y-1 pl-5 text-sm">
				{#each data.warnings as warning}<li>{warning}</li>{/each}
			</ul>
			<div class="mt-3">
				<Button type="button" variant="outline" onclick={() => void copyFixPrompt()} class="min-h-11 rounded-lg border-amber-400 bg-white px-4 py-2 text-sm font-medium text-amber-950 hover:bg-white hover:text-amber-950 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-amber-700 dark:bg-pine-800 dark:text-neutral-100 dark:hover:bg-pine-800 dark:hover:text-neutral-100">{fixCopied ? 'Copied fix prompt' : 'Copy fix prompt for AI'}</Button>
				<span class="sr-only" aria-live="polite">{fixCopied ? 'Copied fix prompt' : ''}</span>
				{#if fixCopyFailed}<p role="alert" class="mt-2 text-sm">Copy did not work here. Select the output text and copy it manually.</p>{/if}
			</div>
		</section>
	{/if}
</div>

{#if renderableLesson}
	{#key data.trackId + ':' + (renderableLesson?.id ?? 'none')}
<Player
		lesson={renderableLesson}
		trackId={data.trackId}
		trackTitle={data.trackTitle}
		moduleTitle={data.moduleTitle}
		moduleHref={data.moduleId ? '/' + data.trackId + '/' + data.moduleId : '/'}
		nextLesson={data.nextLesson}
		recordProgress={false}
	/>
{/key}
{:else}
	<p class="mx-auto mt-6 w-full max-w-3xl px-4 text-sm text-neutral-700 dark:text-neutral-300">
		This draft cannot be rendered yet because its steps are missing or not a list. Fix the warnings above, then reload.
	</p>
{/if}
</main>

<style>
	/* The player header owns the lesson H1. Raise it to the site heading
	   scale on the preview page only; its badges keep their text-xs size. */
	.preview-page :global(h1) {
		font-size: 1.5rem;
		line-height: 2rem;
	}
	@media (min-width: 640px) {
		.preview-page :global(h1) {
			font-size: 1.875rem;
			line-height: 2.25rem;
		}
	}
</style>

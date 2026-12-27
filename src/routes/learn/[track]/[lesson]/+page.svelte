<script lang="ts">
	import Player from '#lib/components/player/Player.svelte';
	import { markLessonSeen } from '#lib/runner/contentSync';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();

	const seenKey = $derived(data.trackId + ':' + data.lesson.id);
	function markCurrentSeen(trackId: string, lessonId: string): void {
		void markLessonSeen(trackId, lessonId).catch(() => {});
	}
	$effect(() => {
		seenKey;
		markCurrentSeen(data.trackId, data.lesson.id);
	});
</script>

<svelte:head>
	<title>{data.lesson.title} · {data.trackTitle} · Stepwise</title>
</svelte:head>

<main class="min-w-0">
	{#key data.trackId + ':' + data.lesson.id}
		<Player
			lesson={data.lesson}
			trackId={data.trackId}
			trackTitle={data.trackTitle}
			moduleTitle={data.moduleTitle}
			moduleHref={'/' + data.trackId + '/' + data.moduleId}
			nextLesson={data.nextLesson}
			nextConcept={data.nextConcept}
		/>
	{/key}
</main>

<script lang="ts">
	import Player from '../../../../lib/components/player/Player.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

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

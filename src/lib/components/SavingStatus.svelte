<script lang="ts">
	import { onMount } from 'svelte';
	import { probeStorage } from '#lib/progress/store';

	let savingWorks = $state<boolean | null>(null);

	onMount(async () => {
		savingWorks = await probeStorage();
	});
</script>

{#if savingWorks === true}
	<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Saving works on this device.</p>
{:else if savingWorks === false}
	<p role="alert" class="mt-2 text-sm text-red-800 dark:text-red-300">Saving is not working in this browser. Export a backup now and keep the file safe.</p>
{/if}

<script lang="ts">
	import { onMount } from 'svelte';
	import { probeStorage } from '#lib/progress/store';

	let savingWorks = $state<boolean | null>(null);

	onMount(async () => {
		savingWorks = await probeStorage();
	});
</script>

<!-- The probe resolves after first paint, so the space is always reserved;
     letting the message appear late shifted every section below it (CLS 0.02).
     One line is not enough: the failure text wraps to 3-4 lines at 320px, so
     reserve that worst case on narrow screens (one line from sm up).
     The message carries its own live region (status for success, alert for
     failure); nesting role="alert" inside aria-live announced it twice. -->
<p class="mt-2 min-h-20 text-sm sm:min-h-5">
	{#if savingWorks === true}
		<span role="status" class="text-neutral-600 dark:text-neutral-400">Saving works on this device.</span>
	{:else if savingWorks === false}
		<span role="alert" class="text-red-800 dark:text-red-300">Saving is not working in this browser. Export a backup now and keep the file safe.</span>
	{/if}
</p>

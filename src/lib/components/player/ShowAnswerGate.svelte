<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	// Friction-gated "Show answer": Player only makes this visible after
	// 2 failed attempts (see canShowAnswer in progress/logic). The extra
	// inline confirm makes the cost explicit: the step counts as skipped.
	let {
		visible,
		onShowAnswer
	}: {
		visible: boolean;
		onShowAnswer: () => void;
	} = $props();

	let confirming = $state(false);

	// Back out of the confirm state whenever the gate hides (correct
	// answer picked, step revealed/skipped, or exam mode). Player also
	// remounts steps per index ({#key index}), which resets this anyway.
	$effect(() => {
		if (!visible) confirming = false;
	});
</script>

{#if visible}
	{#if confirming}
		<div class="mt-3 rounded-xl bg-neutral-100 p-3 text-sm text-neutral-800 dark:bg-pine-800 dark:text-neutral-200">
			<p>Show the answer? This step counts as skipped, not correct.</p>
			<div class="mt-2 flex flex-wrap gap-2">
				<Button variant="default"
					type="button"
					onclick={() => {
						confirming = false;
						onShowAnswer();
					}}
					class="inline-flex min-h-11 items-center rounded-md bg-neutral-900 px-4 py-2 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none hover:bg-neutral-900 dark:hover:bg-neutral-100"
				>Show answer</Button>
				<Button variant="outline"
					type="button"
					onclick={() => (confirming = false)}
					class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 dark:border-input bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
				>Keep trying</Button>
			</div>
		</div>
	{:else}
		<div class="mt-3">
			<Button variant="outline"
				type="button"
				onclick={() => (confirming = true)}
				class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 dark:border-input bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
			>Show answer</Button>
			<p class="mt-1 text-xs text-neutral-600 dark:text-neutral-400">Counts as skipped, not correct.</p>
		</div>
	{/if}
{/if}

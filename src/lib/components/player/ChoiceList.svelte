<script lang="ts">
	let {
		choices,
		selected,
		name,
		legend,
		feedback,
		onSelect
	}: {
		choices: string[];
		selected: number | undefined;
		name: string;
		legend: string;
		feedback: string;
		onSelect: (index: number) => void;
	} = $props();

	const verdictPrefix = $derived.by(() => {
		const match = feedback.match(/^(\u2713|!) (Correct|Not quite) \u2014 /);
		return match ? match[0] : '';
	});
	const verdictRest = $derived(feedback.slice(verdictPrefix.length));
</script>

<div class="min-w-0">
	<div role="radiogroup" aria-label={legend} class="flex flex-col gap-2">
		{#each choices as choice, i}
			<label
				class="flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-2 text-left focus-within:ring-2 focus-within:ring-emerald-700 focus-within:ring-offset-2 focus-within:outline-none {selected === i
					? 'border-emerald-700 bg-emerald-50 font-medium dark:bg-emerald-950'
					: 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 dark:text-neutral-100 hover:border-neutral-400 dark:hover:border-neutral-500'}"
			>
				<input
					type="radio"
					{name}
					value={i}
					checked={selected === i}
					onchange={() => onSelect(i)}
					class="mt-1 h-4 w-4 shrink-0 accent-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
				/>
				<span class="min-w-0 break-words">{choice}</span>
			</label>
		{/each}
	</div>
	<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
		{#if feedback}<p class="rounded-lg bg-neutral-100 dark:bg-neutral-800 p-3 text-sm text-neutral-800 dark:text-neutral-200">{#if verdictPrefix}<span class="font-semibold">{verdictPrefix}</span>{verdictRest}{:else}{feedback}{/if}</p>{/if}
	</div>
</div>

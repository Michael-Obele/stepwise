<script lang="ts">
	import { onMount } from 'svelte';
	import { BarChart, Tooltip } from 'layerchart';

	// Loaded dynamically by CurriculumChart.svelte only when the chart nears
	// the viewport, so layerchart and d3 stay out of the initial home chunk.
	let { rows }: { rows: Array<{ track: string; lessons: number; modules: number }> } = $props();

	let motionReduce = $state(false);
	onMount(() => {
		try {
			motionReduce =
				document.documentElement.dataset.motion === 'reduce' ||
				(document.documentElement.dataset.motion !== 'full' &&
					window.matchMedia('(prefers-reduced-motion: reduce)').matches);
		} catch {
			motionReduce = false;
		}
	});
</script>

<div class="h-64 w-full" role="img" aria-label="Bar chart: Dart has 50 lessons in 10 modules, Go has 56 lessons in 11 modules, and Rust has 50 lessons in 11 modules.">
	<BarChart
		data={rows}
		x="track"
		y="lessons"
		yDomain={[0, 60]}
		padding={{ top: 16, right: 16, bottom: 28, left: 36 }}
		cRange={['#059669']}
		motion={motionReduce ? 'none' : { type: 'tween', duration: 600 }}
		props={{
			yAxis: { classes: { tickLabel: 'fill-neutral-600 dark:fill-neutral-400' } },
			xAxis: { classes: { tickLabel: 'fill-neutral-600 dark:fill-neutral-400' } },
			grid: { class: 'stroke-neutral-200 dark:stroke-neutral-800' }
		}}
	>
		{#snippet tooltip({ context })}
			<Tooltip.Root {context} fadeDuration={motionReduce ? 0 : 100}>
				{#snippet children({ data })}
					<Tooltip.Header value={data.track} />
					<Tooltip.List>
						<Tooltip.Item label="Lessons" value={data.lessons} valueAlign="right" />
						<Tooltip.Item label="Modules" value={data.modules} valueAlign="right" />
					</Tooltip.List>
				{/snippet}
			</Tooltip.Root>
		{/snippet}
	</BarChart>
</div>
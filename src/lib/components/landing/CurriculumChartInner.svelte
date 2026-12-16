<script lang="ts">
    import { onMount } from "svelte";
    import { BarChart, Tooltip } from "layerchart";
    import {
        ensureReducedMotion,
        reducedMotion,
    } from "./reducedMotion.svelte.js";

    // Loaded dynamically by CurriculumChart.svelte only when the chart nears
    // the viewport, so layerchart and d3 stay out of the initial home chunk.
    let {
        rows,
    }: { rows: Array<{ track: string; lessons: number; modules: number }> } =
        $props();

    const motionReduce = $derived(reducedMotion() !== false);
    const chartLabel = $derived(
        rows.length > 0
            ? "Bar chart: " +
                  rows
                      .map(
                          (r) =>
                              r.track +
                              " has " +
                              r.lessons +
                              " lessons in " +
                              r.modules +
                              " modules",
                      )
                      .join(", ") +
                  "."
            : "Bar chart: no tracks.",
    );
    const yMax = $derived(
        Math.max(
            60,
            Math.ceil(Math.max(0, ...rows.map((r) => r.lessons)) * 1.1),
        ),
    );

    onMount(() => {
        ensureReducedMotion();
    });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="h-80 w-full sm:h-96" role="img" tabindex="0" aria-describedby="curriculum-chart-data" aria-label={chartLabel}>
	<BarChart
		data={rows}
		x="track"
		y="lessons"
		yDomain={[0, yMax]}
		padding={{ top: 16, right: 16, bottom: 28, left: 36 }}
		cRange={['#059669']}
		motion={motionReduce ? 'none' : { type: 'tween', duration: 600 }}
		props={{
			yAxis: { classes: { tickLabel: 'text-xs fill-neutral-600 dark:fill-neutral-400' } },
			xAxis: { classes: { tickLabel: 'text-xs fill-neutral-600 dark:fill-neutral-400' } },
			grid: { class: 'stroke-neutral-200 dark:stroke-pine-800' }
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

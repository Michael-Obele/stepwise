<script lang="ts">
	import { onMount } from "svelte";
	import { BarChart, Tooltip } from "layerchart";
	import {
		ensureReducedMotion,
		reducedMotion,
	} from "./reducedMotion.svelte.js";

	// Loaded dynamically by ModuleChart.svelte only when the chart nears
	// the viewport, so layerchart and d3 stay out of the initial home chunk.
	// Wide data: one row per module number, series keys name the tracks.
	let {
		rows,
		series,
	}: {
		rows: Array<{ module: string; values: Record<string, number> }>;
		series: Array<{ key: string; label: string; color: string }>;
	} = $props();

	type Row = { module: string; values: Record<string, number> };

	const motionReduce = $derived(reducedMotion() !== false);
	const chartLabel = $derived.by(() => {
		const parts = series.map((s) => {
			const total = rows.reduce((sum, r) => sum + (r.values[s.key] ?? 0), 0);
			return s.label + " has " + total + " lessons";
		});
		return (
			"Grouped bar chart: lessons in each module, by track. " +
			parts.join(", ") +
			". The full numbers are in the table below the chart."
		);
	});
	const yMax = $derived(
		Math.max(
			6,
			Math.ceil(
				Math.max(
					0,
					...rows.flatMap((r) => series.map((s) => r.values[s.key] ?? 0)),
				) * 1.25,
			),
		),
	);

	onMount(() => {
		ensureReducedMotion();
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="h-80 w-full" role="img" tabindex="0" aria-describedby="module-chart-data" aria-label={chartLabel}>
	<BarChart
		data={rows}
		x="module"
		series={series.map((s) => ({
			key: s.key,
			label: s.label,
			color: s.color,
			value: (d: Row) => d.values[s.key] ?? 0,
		}))}
		seriesLayout="group"
		bandPadding={0.25}
		groupPadding={0.08}
		yDomain={[0, yMax]}
		padding={{ top: 16, right: 16, bottom: 28, left: 36 }}
		motion={motionReduce ? "none" : { type: "tween", duration: 600 }}
		props={{
			yAxis: { classes: { tickLabel: "text-xs fill-neutral-600 dark:fill-neutral-400" } },
			xAxis: { classes: { tickLabel: "text-xs fill-neutral-600 dark:fill-neutral-400" } },
			grid: { class: "stroke-neutral-200 dark:stroke-pine-800" },
		}}
	>
		{#snippet tooltip({ context })}
			<Tooltip.Root {context} fadeDuration={motionReduce ? 0 : 100}>
				{#snippet children({ data })}
					{@const row = (data?.values ? data : (data?.datum ?? data)) as Row | undefined}
					<Tooltip.Header value={"Module " + (row?.module ?? "")} />
					<Tooltip.List>
						{#each series as s (s.key)}
							<Tooltip.Item label={s.label} value={row?.values?.[s.key] ?? 0} valueAlign="right" />
						{/each}
					</Tooltip.List>
				{/snippet}
			</Tooltip.Root>
		{/snippet}
	</BarChart>
</div>

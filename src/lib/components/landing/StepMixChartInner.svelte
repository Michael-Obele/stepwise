<script lang="ts">
	import { onMount } from "svelte";
	import { BarChart, Tooltip } from "layerchart";
	import {
		ensureReducedMotion,
		reducedMotion,
	} from "./reducedMotion.svelte.js";

	// Loaded dynamically by StepMixChart.svelte only when the chart nears
	// the viewport, so layerchart and d3 stay out of the initial home chunk.
	// Horizontal absolute stack: one bar per track, segments are step groups.
	// Wide data: series keys name the group fields on each row.
	let {
		rows,
		series,
	}: {
		rows: Array<{
			trackId: string;
			track: string;
			read: number;
			predict: number;
			do: number;
			check: number;
			map: number;
			finish: number;
			total: number;
		}>;
		series: Array<{ key: string; label: string; color: string }>;
	} = $props();

	type Row = {
		trackId: string;
		track: string;
		read: number;
		predict: number;
		do: number;
		check: number;
		map: number;
		finish: number;
		total: number;
	};

	const motionReduce = $derived(reducedMotion() !== false);
	const chartLabel = $derived.by(() => {
		const totalSteps = rows.reduce((sum, r) => sum + r.total, 0);
		const parts = rows.map(
			(r) =>
				r.track +
				" has " +
				r.total +
				" steps (" +
				series
					.map((s) => s.label + " " + (r[s.key as keyof Row] as number))
					.join(", ") +
				")",
		);
		return (
			"Horizontal stacked bar chart: what steps are made of, per track. " +
			totalSteps +
			" steps in all. " +
			parts.join(". ") +
			". The full numbers are in the table below the chart."
		);
	});
	const xMax = $derived(
		Math.max(
			100,
			Math.ceil(Math.max(0, ...rows.map((r) => r.total)) * 1.1),
		),
	);

	onMount(() => {
		ensureReducedMotion();
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="h-80 w-full" role="img" tabindex="0" aria-describedby="step-mix-chart-data" aria-label={chartLabel}>
	<BarChart
		data={rows}
		orientation="horizontal"
		y="track"
		{series}
		seriesLayout="stack"
		xDomain={[0, xMax]}
		padding={{ top: 8, right: 16, bottom: 28, left: 56 }}
		motion={motionReduce ? "none" : { type: "tween", duration: 600 }}
		props={{
			xAxis: { classes: { tickLabel: "text-xs fill-neutral-600 dark:fill-neutral-400" } },
			yAxis: { classes: { tickLabel: "text-xs fill-neutral-600 dark:fill-neutral-400" } },
			grid: { class: "stroke-neutral-200 dark:stroke-pine-800" },
		}}
	>
		{#snippet tooltip({ context })}
			<Tooltip.Root {context} fadeDuration={motionReduce ? 0 : 100}>
				{#snippet children({ data })}
					{@const row = (data?.track ? data : (data?.datum ?? data)) as Row | undefined}
					<Tooltip.Header value={row?.track ?? ""} />
					<Tooltip.List>
						{#each series as s (s.key)}
							<Tooltip.Item label={s.label} value={(row?.[s.key as keyof Row] as number | undefined) ?? 0} valueAlign="right" />
						{/each}
						<Tooltip.Item label="Total steps" value={row?.total ?? 0} valueAlign="right" />
					</Tooltip.List>
				{/snippet}
			</Tooltip.Root>
		{/snippet}
	</BarChart>
</div>

<script lang="ts">
	import { onMount } from "svelte";
	import { BarChart, Tooltip } from "layerchart";
	import {
		ensureReducedMotion,
		reducedMotion,
	} from "./reducedMotion.svelte.js";

	// Loaded dynamically by TrackMinutesChart.svelte only when the chart
	// nears the viewport, so layerchart and d3 stay out of the initial
	// home chunk. Horizontal absolute stack: one bar per track, segments
	// are modules in order. Wide form: series keys m0, m1, ... name the
	// module position fields built below (0 when a track has fewer
	// modules), matching the direct-field stack in StepMixChartInner.
	let {
		rows,
		series,
	}: {
		rows: Array<{
			trackId: string;
			track: string;
			total: number;
			modules: Array<{ moduleId: string; label: string; minutes: number }>;
		}>;
		series: Array<{ key: string; label: string; color: string }>;
	} = $props();

	type Row = {
		trackId: string;
		track: string;
		total: number;
		modules: Array<{ moduleId: string; label: string; minutes: number }>;
	};
	type WideRow = { track: string; total: number } & Record<string, number | string>;

	const motionReduce = $derived(reducedMotion() !== false);
	const wideRows = $derived.by(() =>
		rows.map((r) => {
			const wide: WideRow = { track: r.track, total: r.total };
			for (const s of series) wide[s.key] = 0;
			r.modules.forEach((m, i) => {
				wide["m" + i] = m.minutes;
			});
			return wide;
		}),
	);
	const chartLabel = $derived.by(() => {
		const parts = rows.map(
			(r) =>
				r.track +
				" needs " +
				r.total +
				" minutes in " +
				r.modules.length +
				(r.modules.length === 1 ? " module" : " modules"),
		);
		return (
			"Horizontal stacked bar chart: minutes to finish each track, stacked by module. " +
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
<div class="h-64 w-full" role="img" tabindex="0" aria-describedby="track-minutes-chart-data" aria-label={chartLabel}>
	<BarChart
		data={wideRows}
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
					{@const row = (data?.track ? data : (data?.datum ?? data)) as WideRow | undefined}
					<Tooltip.Header value={row?.track ?? ""} />
					<Tooltip.List>
						{#each series as s (s.key)}
							<Tooltip.Item label={s.label} value={Number(row?.[s.key] ?? 0)} valueAlign="right" />
						{/each}
						<Tooltip.Item label="Total minutes" value={row?.total ?? 0} valueAlign="right" />
					</Tooltip.List>
				{/snippet}
			</Tooltip.Root>
		{/snippet}
	</BarChart>
</div>

<script lang="ts">
	import { onMount, type Component } from "svelte";

	// Same lazy pattern as ModuleChart.svelte: layerchart and d3 load only
	// when this chart nears the viewport, once. Until then the placeholder
	// and the visually hidden table carry the same numbers. Series colors
	// live here so the legend can render before the chart loads.
	//
	// Module palette, by module position (documented): emerald and teal
	// pairs darkening from the 500 step to the 800 step, then repeating
	// the mid shades for later modules. Every shade stays distinguishable
	// on the light card and on the dark pine card, and neighbours always
	// differ, so no segment blends into its neighbour or the background
	// in either theme.
	let {
		rows,
		takeaway,
	}: {
		rows: Array<{
			trackId: string;
			track: string;
			total: number;
			modules: Array<{ moduleId: string; label: string; minutes: number }>;
		}>;
		takeaway: string;
	} = $props();

	const MODULE_COLORS = [
		"#10b981",
		"#14b8a6",
		"#059669",
		"#0d9488",
		"#047857",
		"#0f766e",
		"#065f46",
		"#115e59",
		"#10b981",
		"#14b8a6",
		"#059669",
		"#0d9488",
	];
	const series = $derived.by(() => {
		const maxModules = Math.max(0, ...rows.map((r) => r.modules.length));
		return Array.from({ length: maxModules }, (_, i) => ({
			key: "m" + i,
			label: "Module " + (i + 1),
			color: MODULE_COLORS[i % MODULE_COLORS.length],
		}));
	});

	type ChartProps = {
		rows: Array<{
			trackId: string;
			track: string;
			total: number;
			modules: Array<{ moduleId: string; label: string; minutes: number }>;
		}>;
		series: Array<{ key: string; label: string; color: string }>;
	};
	let Inner = $state<Component<ChartProps> | null>(null);
	let loadError = $state(false);
	let node = $state<HTMLElement | null>(null);

	function loadInner(): void {
		void import("./TrackMinutesChartInner.svelte")
			.then((m) => {
				Inner = m.default;
			})
			.catch(() => {
				loadError = true;
			});
	}

	onMount(() => {
		if (!node || typeof IntersectionObserver === "undefined") {
			loadInner();
			return;
		}
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					observer.disconnect();
					loadInner();
				}
			},
			{ rootMargin: "200px" },
		);
		observer.observe(node);
		return () => observer.disconnect();
	});
</script>

<div bind:this={node} class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
	<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
		<h3 class="text-sm font-medium">Minutes to finish each track</h3>
		<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{takeaway}</p>
		<ul class="mt-3 flex flex-wrap gap-x-4 gap-y-1" aria-label="Modules">
			{#each series as s (s.key)}
				<li class="flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-400">
					<span aria-hidden="true" class="inline-block h-2.5 w-2.5 rounded-sm" style="background-color: {s.color}"></span>{s.label}
				</li>
			{/each}
		</ul>
		{#if Inner}
			<Inner {rows} {series} />
		{:else}
			<div class="flex h-64 w-full items-center justify-center px-4 text-center text-sm text-neutral-500 dark:text-neutral-400">
				{loadError ? "Chart could not load. The numbers are in the table below." : "Chart loads when it scrolls into view. The numbers are in the table below."}
			</div>
		{/if}
		<div class="sr-only">
		<table id="track-minutes-chart-data">
			<caption>Minutes per module, by track</caption>
			<thead>
				<tr><th scope="col">Track and module</th><th scope="col">Minutes</th></tr>
			</thead>
			<tbody>
				{#each rows as row (row.trackId)}
					{#each row.modules as m (m.moduleId)}
						<tr><th scope="row">{row.track}: {m.label}</th><td>{m.minutes}</td></tr>
					{/each}
				{/each}
			</tbody>
		</table>
		</div>
	</div>
</div>

<script lang="ts">
	import { onMount, type Component } from "svelte";

	// Same lazy pattern as CurriculumChart.svelte: layerchart and d3 load
	// only when this chart nears the viewport, once. Until then the
	// placeholder and the visually hidden table carry the same numbers.
	// Series colors live here so the legend can render before the chart loads.
	let {
		rows,
		tracks,
		takeaway,
	}: {
		rows: Array<{ module: string; values: Record<string, number> }>;
		tracks: Array<{ id: string; title: string }>;
		takeaway: string;
	} = $props();

	const TRACK_COLORS: Record<string, string> = {
		dart: "#059669",
		go: "#d97706",
		rust: "#0f766e",
		python: "#78716c",
	};
	const FALLBACK_COLORS = ["#059669", "#d97706", "#0f766e", "#78716c"];
	const series = $derived(
		tracks.map((t, i) => ({
			key: t.id,
			label: t.title,
			color: TRACK_COLORS[t.id] ?? FALLBACK_COLORS[i % FALLBACK_COLORS.length],
		})),
	);

	type ChartProps = {
		rows: Array<{ module: string; values: Record<string, number> }>;
		series: Array<{ key: string; label: string; color: string }>;
	};
	let Inner = $state<Component<ChartProps> | null>(null);
	let loadError = $state(false);
	let node = $state<HTMLElement | null>(null);

	function loadInner(): void {
		void import("./ModuleChartInner.svelte")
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
		<h3 class="text-sm font-medium">Lessons in each module, by track</h3>
		<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{takeaway}</p>
		<ul class="mt-3 flex flex-wrap gap-x-4 gap-y-1" aria-label="Tracks">
			{#each series as s (s.key)}
				<li class="flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-400">
					<span aria-hidden="true" class="inline-block h-2.5 w-2.5 rounded-sm" style="background-color: {s.color}"></span>{s.label}
				</li>
			{/each}
		</ul>
		{#if Inner}
			<Inner {rows} {series} />
		{:else}
			<div class="flex h-80 w-full items-center justify-center px-4 text-center text-sm text-neutral-500 dark:text-neutral-400">
				{loadError ? "Chart could not load. The numbers are in the table below." : "Chart loads when it scrolls into view. The numbers are in the table below."}
			</div>
		{/if}
		<table id="module-chart-data" class="sr-only">
			<caption>Lessons in each module, by track</caption>
			<thead>
				<tr><th scope="col">Module</th>{#each tracks as t (t.id)}<th scope="col">{t.title}</th>{/each}</tr>
			</thead>
			<tbody>
				{#each rows as row (row.module)}
					<tr><th scope="row">{row.module}</th>{#each tracks as t (t.id)}<td>{row.values[t.id] ?? 0}</td>{/each}</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

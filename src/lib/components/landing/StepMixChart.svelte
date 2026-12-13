<script lang="ts">
	import { onMount, type Component } from "svelte";

	// Same lazy pattern as CurriculumChart.svelte: layerchart and d3 load
	// only when this chart nears the viewport, once. Until then the
	// placeholder and the visually hidden table carry the same numbers.
	// Group definitions mirror STEP_GROUPS in src/routes/+page.server.ts,
	// which counts steps by type server side: Read (say, showCode),
	// Predict (predict), Do (fill, edit, parsons, order, run),
	// Check (quiz, recall), Map it out (match, trace, spotbug, diagram),
	// Finish (recap).
	let {
		rows,
		takeaway,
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
		takeaway: string;
	} = $props();

	const series: Array<{ key: string; label: string; color: string }> = [
		{ key: "read", label: "Read", color: "#059669" },
		{ key: "predict", label: "Predict", color: "#d97706" },
		{ key: "do", label: "Do", color: "#10b981" },
		{ key: "check", label: "Check", color: "#047857" },
		{ key: "map", label: "Map it out", color: "#14b8a6" },
		{ key: "finish", label: "Finish", color: "#78716c" },
	];

	type ChartProps = {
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
	};
	let Inner = $state<Component<ChartProps> | null>(null);
	let loadError = $state(false);
	let node = $state<HTMLElement | null>(null);

	function loadInner(): void {
		void import("./StepMixChartInner.svelte")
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
		<h3 class="text-sm font-medium">What steps are made of</h3>
		<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{takeaway}</p>
		<ul class="mt-3 flex flex-wrap gap-x-4 gap-y-1" aria-label="Step groups">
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
		<div class="sr-only">
		<table id="step-mix-chart-data">
			<caption>Steps by group, per track</caption>
			<thead>
				<tr><th scope="col">Track and group</th><th scope="col">Steps</th></tr>
			</thead>
			<tbody>
				{#each rows as row (row.trackId)}
					{#each series as s (s.key)}
						<tr><th scope="row">{row.track}: {s.label}</th><td>{row[s.key as keyof typeof row] ?? 0}</td></tr>
					{/each}
					<tr><th scope="row">{row.track}: Total steps</th><td>{row.total}</td></tr>
				{/each}
			</tbody>
		</table>
		</div>
	</div>
</div>

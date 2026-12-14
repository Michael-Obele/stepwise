<script lang="ts">
    import { onMount, type Component } from "svelte";

    // Wrapper for the layerchart bar chart. The chart build (layerchart and
    // d3) loads dynamically only when this section nears the viewport, once.
    // Server render and no-JS visitors get the placeholder text plus the
    // visually hidden data table, which carries the same numbers.
    let {
        rows,
    }: { rows: Array<{ track: string; lessons: number; modules: number }> } =
        $props();

    type ChartProps = {
        rows: Array<{ track: string; lessons: number; modules: number }>;
    };
    let Inner = $state<Component<ChartProps> | null>(null);
    let loadError = $state(false);
    let node = $state<HTMLElement | null>(null);

    function loadInner(): void {
        void import("./CurriculumChartInner.svelte")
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
		{#if Inner}
			<Inner {rows} />
		{:else}
			<div class="flex h-80 w-full items-center justify-center px-4 text-center text-sm text-neutral-500 dark:text-neutral-400 sm:h-96">
				{loadError ? 'Chart could not load. The numbers are in the table below.' : 'Chart loads when it scrolls into view. The numbers are in the table below.'}
			</div>
		{/if}
		<table id="curriculum-chart-data" class="sr-only">
			<caption>Lessons and modules per track</caption>
			<thead>
				<tr><th scope="col">Track</th><th scope="col">Lessons</th><th scope="col">Modules</th></tr>
			</thead>
			<tbody>
				{#each rows as row (row.track)}
					<tr><th scope="row">{row.track}</th><td>{row.lessons}</td><td>{row.modules}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

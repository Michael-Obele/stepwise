<script lang="ts">
    import { onMount } from "svelte";
    import { Button } from "#lib/components/ui/button";

    type Mode = "system" | "light" | "dark";
    const KEY = "stepwise-theme";
    const options: { value: Mode; label: string }[] = [
        { value: "system", label: "System" },
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
    ];

    let mode = $state<Mode>("system");
    let animate = $state(false);
    const activeIndex = $derived(
        options.findIndex((option) => option.value === mode),
    );

    function storedMode(): Mode {
        try {
            const value = localStorage.getItem(KEY);
            return value === "light" || value === "dark" || value === "system"
                ? value
                : "system";
        } catch {
            return "system";
        }
    }

    function apply(next: Mode) {
        try {
            const dark =
                next === "dark" ||
                (next === "system" &&
                    window.matchMedia("(prefers-color-scheme: dark)").matches);
            const root = document.documentElement;
            root.classList.toggle("dark", dark);
            root.dataset.theme = dark ? "dark" : "light";
        } catch {
            // No DOM (SSR) or blocked storage: keep the default light paint.
        }
    }

    function setMode(next: Mode) {
        animate = true;
        mode = next;
        try {
            localStorage.setItem(KEY, next);
        } catch {
            // Storage may be unavailable; the toggle still applies for this page.
        }
        apply(next);
    }

    onMount(() => {
        mode = storedMode();
        apply(mode);
        const query = window.matchMedia("(prefers-color-scheme: dark)");
        const onChange = () => {
            if (mode === "system") apply(mode);
        };
        query.addEventListener("change", onChange);
        return () => query.removeEventListener("change", onChange);
    });
</script>

<div
    role="group"
    aria-label="Theme"
    class="relative inline-grid shrink-0 grid-cols-3 rounded-xl border border-neutral-300 bg-white p-0.5 dark:border-input dark:bg-pine-800"
>
    <!-- Matches the outline Button variant so the active highlight slides between options. -->
    <span
        aria-hidden="true"
        class="pointer-events-none absolute inset-y-0.5 left-0.5 z-0 rounded-md border border-border bg-background shadow-xs dark:border-input dark:bg-input/30 {animate
            ? 'transition-transform duration-200 ease-out'
            : ''}"
        style:width="calc((100% - 0.25rem) / 3)"
        style:transform={`translateX(${activeIndex * 100}%)`}
    ></span>
    {#each options as option (option.value)}
        <Button
            type="button"
            variant="ghost"
            aria-pressed={mode === option.value}
            aria-label={option.label + " theme"}
            onclick={() => setMode(option.value)}
            class="relative z-10 inline-flex min-h-11 w-full items-center justify-center rounded-md px-2 active:hover:bg-none py-1 text-xs font-medium transition-all focus-visible:ring-2 hover:bg-none focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
        >
            {option.label}
        </Button>
    {/each}
</div>

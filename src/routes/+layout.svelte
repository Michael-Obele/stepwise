<script lang="ts">
    import "./layout.css";
    import { onMount } from "svelte";
    import favicon from "../lib/assets/favicon.svg";
    import SiteNav from "../lib/components/landing/SiteNav.svelte";
    import SiteFooter from "../lib/components/landing/SiteFooter.svelte";
    import { Toaster } from "../lib/components/ui/sonner/index.js";
    import { getReducedMotion } from "../lib/progress/store";
    import type { LayoutProps } from "./$types";
    import { browser, dev } from "$app/env";
    import { Agentation, type AnnotationProps } from "sv-agentation";

    let { data, children }: LayoutProps = $props();
    const playgroundAnnotationProps: AnnotationProps = {
        toolbarPosition: "top-left",
    };

    // Stepwise theme is custom: ThemeToggle stores system|light|dark in
    // localStorage "stepwise-theme" and app.html/ThemeToggle resolve it to
    // data-theme="light"|"dark" on <html>. Follow that resolved attribute
    // (not mode-watcher, whose storage key is different) so toasts match.
    type ToastTheme = "light" | "dark" | "system";
    function initialToastTheme(): ToastTheme {
        try {
            const resolved = document.documentElement.dataset.theme;
            if (resolved === "light" || resolved === "dark") return resolved;
            const stored = localStorage.getItem("stepwise-theme");
            if (stored === "light" || stored === "dark" || stored === "system")
                return stored;
        } catch {
            // SSR or blocked storage: svelte-sonner's system default applies.
        }
        return "system";
    }
    let toastTheme = $state<ToastTheme>(initialToastTheme());

    onMount(() => {
        const sync = () => {
            toastTheme = initialToastTheme();
        };
        sync();
        const observer = new MutationObserver(sync);
        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["data-theme"],
        });
        return () => observer.disconnect();
    });

    // Reduced-motion override lives in IndexedDB (settings store). Apply it on
    // mount so every page honours it; layout.css handles the system default.
    onMount(async () => {
        try {
            const motion = await getReducedMotion();
            if (motion) document.documentElement.dataset.motion = motion;
        } catch {
            // IndexedDB unavailable: the media-query default in layout.css still applies.
        }
    });
</script>

<svelte:head>
    <link rel="icon" href={favicon} />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <meta
        name="theme-color"
        media="(prefers-color-scheme: light)"
        content="#faf8f3"
    />
    <meta
        name="theme-color"
        media="(prefers-color-scheme: dark)"
        content="#071613"
    />
</svelte:head>

<a
    href="#main-content"
    class="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-emerald-900 focus:shadow focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:focus:bg-pine-900 dark:focus:text-emerald-200"
>
    Skip to main content
</a>
<div class="flex min-h-screen flex-col">
    <SiteNav tracks={data.navTracks} />

    <div id="main-content" tabindex="-1" class="flex-1 focus:outline-none">
        {@render children()}
    </div>
    <SiteFooter tracks={data.navTracks} />
</div>
<Toaster theme={toastTheme} position="bottom-right" closeButton />
{#if browser && dev}<Agentation {...playgroundAnnotationProps} />{/if}

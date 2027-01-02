<script lang="ts">
    import "./layout.css";
    import { onMount, untrack } from "svelte";
    import favicon from "#lib/assets/favicon.svg";
    // Preloaded below so the latin Inter face is ready before first paint;
    // without it the swap reflowed the page by ~26px (CLS 0.02-0.04).
    import interWoff2 from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
    import robotoMonoWoff2 from "@fontsource-variable/roboto-mono/files/roboto-mono-latin-wght-normal.woff2?url";
    import SiteNav from "#lib/components/landing/SiteNav.svelte";
    import SiteFooter from "#lib/components/landing/SiteFooter.svelte";
    import { Toaster } from "#lib/components/ui/sonner/index.js";
    import { Button } from "#lib/components/ui/button/index.js";
    import { getReducedMotion } from "#lib/progress/store";
    import { mergeNavTracks, refreshLocalTracks } from "#lib/runner/localTracks.svelte";
    import { page } from "$app/state";
    import type { LayoutProps } from "./$types";
    import { browser, dev } from "$app/env";
    import { goto, invalidateAll } from "$app/navigation";
    import { Agentation, type AnnotationProps } from "sv-agentation";
    import XIcon from "@lucide/svelte/icons/x";

    let { data, children }: LayoutProps = $props();

    const navTracks = $derived(mergeNavTracks(data.navTracks));

    // Local browser imports and companion syncs live in IndexedDB, not in the
    // server layout load, so refresh the tracks on every route change.
    $effect(() => {
        void page.url.pathname;
        void refreshLocalTracks(untrack(() => data.navTracks));
    });

    // Offline feedback: no service worker, so a client navigation while
    // offline would fetch, fail, and fall back to the browser's dead offline
    // page. Block the click in the capture phase (the SvelteKit router bails
    // on defaultPrevented), explain why, and offer Retry.
    let online = $state(true);
    let offlineDismissed = $state(false);
    let pendingHref = $state<string | null>(null);
    let retrying = $state(false);
    let retryNote = $state("");

    function findAnchor(event: MouseEvent): HTMLAnchorElement | null {
        const el = event.target;
        if (!(el instanceof Element)) return null;
        const anchor = el.closest("a[href]");
        return anchor instanceof HTMLAnchorElement ? anchor : null;
    }

    function isPlainSameTabLink(
        event: MouseEvent,
        anchor: HTMLAnchorElement,
    ): boolean {
        return (
            event.button === 0 &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            !event.altKey &&
            (!anchor.target || anchor.target === "_self") &&
            !anchor.hasAttribute("download")
        );
    }

    // Same pathname + search as this page: a fragment jump (e.g.
    // /dashboard#companion-settings while already on /dashboard) needs no
    // network, so it must not be treated as an offline navigation.
    function isSamePage(url: URL): boolean {
        return (
            url.origin === location.origin &&
            url.pathname + url.search === location.pathname + location.search
        );
    }

    // The offline event is not guaranteed (some emulation and some platforms
    // only flip navigator.onLine), so trust the live value at the moment of
    // the click and repair the reactive state when the two disagree.
    function syncOnlineFromBrowser(): boolean {
        const live = navigator.onLine;
        if (live !== online) online = live;
        return live;
    }

    function blockOfflineNavigation(event: MouseEvent): void {
        if (syncOnlineFromBrowser()) return;
        const anchor = findAnchor(event);
        if (!anchor) return;
        let url: URL;
        try {
            url = new URL(anchor.href);
        } catch {
            return;
        }
        // mailto:/tel: and download links need no page load, so the
        // offline note would be false for them.
        if (
            (url.protocol !== "http:" && url.protocol !== "https:") ||
            anchor.hasAttribute("download")
        )
            return;
        if (isPlainSameTabLink(event, anchor)) {
            if (isSamePage(url)) return;
            event.preventDefault();
            pendingHref =
                url.origin === location.origin
                    ? url.pathname + url.search + url.hash
                    : null;
            retryNote =
                url.origin === location.origin
                    ? ""
                    : "That link needs a connection, which is not available right now.";
            offlineDismissed = false;
            return;
        }
        // Modifier-clicks and new-tab links are never blocked here (the
        // browser handles them in the other tab or context), but the user
        // still gets told they need a connection.
        offlineDismissed = false;
        pendingHref =
            url.origin === location.origin && !isSamePage(url)
                ? url.pathname + url.search + url.hash
                : null;
        retryNote =
            "That link needs a connection, which is not available right now.";
    }

    async function retryNavigation(): Promise<void> {
        if (retrying) return;
        const live = syncOnlineFromBrowser();
        retryNote = "";
        if (!live) {
            offlineDismissed = false;
            retryNote = "Still offline.";
            return;
        }
        retrying = true;
        const href = pendingHref;
        try {
            if (href) await goto(href);
            else await invalidateAll();
            pendingHref = null;
        } catch {
            // Still unreachable (the browser may still claim to be online):
            // keep the banner up with the same target and say so, instead of
            // trusting navigator.onLine and hiding the failure.
            online = false;
            offlineDismissed = false;
            retryNote =
                "Still unreachable. Check your connection and try again.";
        } finally {
            retrying = false;
        }
    }

    onMount(() => {
        const sync = () => {
            online = navigator.onLine;
            retryNote = "";
            if (online) offlineDismissed = false;
        };
        sync();
        document.addEventListener("click", blockOfflineNavigation, true);
        window.addEventListener("online", sync);
        window.addEventListener("offline", sync);
        return () => {
            document.removeEventListener("click", blockOfflineNavigation, true);
            window.removeEventListener("online", sync);
            window.removeEventListener("offline", sync);
        };
    });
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
    function resolvedThemeColor(): string {
        try {
            return document.documentElement.dataset.theme === "dark"
                ? "#071613"
                : "#faf8f3";
        } catch {
            return "#faf8f3";
        }
    }
    let toastTheme = $state<ToastTheme>(initialToastTheme());
    let themeColor = $state(resolvedThemeColor());

    onMount(() => {
        const sync = () => {
            toastTheme = initialToastTheme();
            themeColor = resolvedThemeColor();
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
    <link rel="alternate" type="text/plain" href="/llms.txt" title="Stepwise for AI agents" />
    <link
        rel="preload"
        href={interWoff2}
        as="font"
        type="font/woff2"
        crossorigin="anonymous"
    />
    <link
        rel="preload"
        href={robotoMonoWoff2}
        as="font"
        type="font/woff2"
        crossorigin="anonymous"
    />
    <meta name="theme-color" content={themeColor} />
</svelte:head>

<a
    href="#main-content"
    class="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-emerald-900 focus:shadow focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:focus:bg-pine-900 dark:focus:text-emerald-200"
>
    Skip to main content
</a>
<div class="flex min-h-screen flex-col">
    <SiteNav tracks={navTracks} />

    <div id="main-content" tabindex="-1" class="flex-1 focus:outline-none">
        {@render children()}
    </div>
    <SiteFooter tracks={navTracks} />
</div>
<Toaster theme={toastTheme} position="bottom-right" closeButton />
{#if !online && !offlineDismissed}
    <div
        class="fixed inset-x-4 bottom-4 z-50 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 shadow-lg sm:inset-x-auto sm:left-4 sm:max-w-md dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
    >
        <p class="min-w-0 flex-1 font-medium" role="status">
            You're offline. Pages can't load until you reconnect.
            {#if retryNote}<span class="font-normal">{retryNote}</span>{/if}
        </p>
        <Button
            size="sm"
            variant="outline"
            class="border-amber-400 text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-100 dark:hover:bg-amber-900"
            onclick={() => void retryNavigation()}
            disabled={retrying}
        >
            {retrying ? "Retrying…" : "Retry"}
        </Button>
        <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Dismiss offline message"
            class="text-amber-950 hover:bg-amber-100 dark:text-amber-100 dark:hover:bg-amber-900"
            onclick={() => (offlineDismissed = true)}
        >
            <XIcon class="size-4" />
        </Button>
    </div>
{/if}
{#if browser && dev}<Agentation {...playgroundAnnotationProps} />{/if}

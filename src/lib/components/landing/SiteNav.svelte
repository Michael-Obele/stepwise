<script lang="ts">
    import { onMount } from "svelte";
    import { cn } from "#lib/utils.js";
    import { page } from "$app/state";
    import MenuIcon from "@lucide/svelte/icons/menu";
    import ThemeToggle from "#lib/components/ThemeToggle.svelte";
    import favicon from "#lib/assets/favicon.svg";
    import {
        companionStatus,
        companionStatusDotClass,
        companionStatusPhrase,
        ensureCompanionStatusPolling,
    } from "#lib/runner/companionStatus.svelte";
    import * as NavigationMenu from "#lib/components/ui/navigation-menu/index.js";
    import { navigationMenuTriggerStyle } from "#lib/components/ui/navigation-menu/navigation-menu-trigger.svelte";
    import * as Sheet from "#lib/components/ui/sheet/index.js";
    import StartPickerDialog from "./StartPickerDialog.svelte";
    import { openStartPicker } from "./startPicker.svelte.js";
    import { Button } from "#lib/components/ui/button/index.js";

    // CLI-installed shadcn-svelte primitives (verified via shadcn-svelte-get,
    // packageManager bun):
    // bun x shadcn-svelte@latest add navigation-menu sheet
    // Docs: https://www.shadcn-svelte.com/docs/components/navigation-menu
    // Docs: https://www.shadcn-svelte.com/docs/components/sheet
    let { tracks = [] }: { tracks?: { id: string; title: string }[] } =
        $props();

    // Rendered once from the root layout, so current-page state comes from
    // the URL instead of a per-page prop.
    const pathname = $derived(page.url.pathname);
    const landing = $derived(pathname === "/");
    const onSetup = $derived(
        pathname === "/setup" || pathname.startsWith("/setup/"),
    );
    const onDashboard = $derived(
        pathname === "/dashboard" || pathname.startsWith("/dashboard/"),
    );
    // The header "Choose a language" CTA duplicates the lesson chrome once a
    // learner is already inside the learning area.
    const onLearn = $derived(
        pathname === "/learn" || pathname.startsWith("/learn/"),
    );

    // Status stays in the name (the dot is decorative), and the visible
    // "Companion" word is part of it for label-in-name.
    const companionAriaLabel = $derived(
        "Companion: " +
            companionStatusPhrase(companionStatus.kind) +
            ". Open companion settings.",
    );
    // Same-hash clicks fire no hashchange, so re-clicking the chip while the
    // dashboard is already on that hash would do nothing with the section
    // collapsed. Re-dispatch the event so the dashboard opens and scrolls.
    function onCompanionClick(): void {
        if (
            pathname === "/dashboard" &&
            window.location.hash === "#companion-settings"
        ) {
            window.dispatchEvent(new HashChangeEvent("hashchange"));
        }
    }

    const onThisPageLinks = [
        { label: "How it works", href: "/#how" },
        { label: "Runs locally", href: "/#local" },
        { label: "Any language", href: "/#any-language" },
        { label: "Progress", href: "/#progress" },
    ];
    const setupLinks = [
        { label: "Start", href: "/setup#start" },
        { label: "Run code", href: "/setup/run#setup-code" },
        { label: "Toolchains", href: "/setup/run#toolchains" },
        { label: "Build with AI", href: "/setup/build#build-with-ai" },
        { label: "Progress", href: "/setup/help#progress" },
        { label: "Troubleshooting", href: "/setup/help#troubleshooting" },
    ];

    // Active-link pill (current page/section must be visible in every nav
    // surface; never colour alone, so every pill is paired with
    // aria-current). Light: emerald-800 #065f46 on emerald-50 #ecfdf5 =
    // 7.29:1. Dark: emerald-200 #a7f3d0 on pine-800 #1d3a2f = 9.64:1.
    const ACTIVE_PILL =
        "rounded-md bg-emerald-50 font-medium text-emerald-800 hover:bg-emerald-50 hover:text-emerald-800 dark:bg-pine-800 dark:text-emerald-200 dark:hover:bg-pine-800 dark:hover:text-emerald-200";
    const LANDING_SECTION_IDS = ["how", "local", "any-language", "progress"];
    const SETUP_SECTION_IDS = [
        "start",
        "setup-code",
        "toolchains",
        "build-with-ai",
        "import",
        "downloads",
        "progress",
        "troubleshooting",
    ];

    // Learn trigger counts as active on the landing page, a track page,
    // or a lesson page. On learning routes themselves the trigger also
    // carries aria-current="page" (like the Dashboard link), since no
    // menu item is the current page there; on other active routes the
    // item inside the open menu carries aria-current instead.
    const learnActive = $derived(
        landing ||
            pathname === "/lessons" ||
            pathname.startsWith("/learn/") ||
            tracks.some(
                (track) =>
                    pathname === "/" + track.id ||
                    pathname.startsWith("/" + track.id + "/"),
            ),
    );

    // A track owns its track page, its module pages, and its concept
    // pages, so the matching menu item carries aria-current there.
    // /learn/<id>/ pages are excluded: the Learn trigger carries it there.
    function trackPathActive(trackId: string): boolean {
        return (
            pathname === "/" + trackId ||
            pathname.startsWith("/" + trackId + "/") ||
            pathname.startsWith("/concepts/" + trackId + "/")
        );
    }

    function sectionIdFromHref(href: string): string {
        return href.split("#")[1] ?? "";
    }

    let activeAnchor = $state<string | null>(null);
    let activeSetupSection = $state<string | null>(null);

    function isAnchorActive(href: string): boolean {
        return landing && activeAnchor === sectionIdFromHref(href);
    }
    function sheetLinkClass(active: boolean): string {
        return cn(
            "inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-200",
            active && ACTIVE_PILL,
        );
    }
    function observeSections(
        ids: string[],
        lineY: number,
        setActive: (id: string) => void,
    ): () => void {
        const onEntries: IntersectionObserverCallback = (entries) => {
            // 1px activation line just under the sticky bars: only a
            // section crossing that line reports isIntersecting.
            // Exits are ignored, so the last active section stays
            // highlighted across gaps between sections. If several
            // intersect in one callback, the one with the greatest
            // top at or above the line wins, else the first.
            const intersecting = entries.filter(
                (entry) => entry.isIntersecting,
            );
            if (intersecting.length === 0) return;
            const byTopDesc = [...intersecting].sort(
                (a, b) => b.boundingClientRect.top - a.boundingClientRect.top,
            );
            const winner =
                byTopDesc.find(
                    (entry) => entry.boundingClientRect.top <= lineY,
                ) ?? intersecting[0];
            if (winner) setActive(winner.target.id);
        };
        // CSS calc inside rootMargin is not reliably accepted, so build
        // the 1px band (lineY..lineY+1) in plain pixels from the
        // current viewport height, and recreate the observer on resize.
        let observer: IntersectionObserver | undefined;
        const start = () => {
            observer?.disconnect();
            const margin = `-${lineY}px 0px ${-(window.innerHeight - lineY - 1)}px 0px`;
            observer = new IntersectionObserver(onEntries, {
                rootMargin: margin,
                threshold: 0,
            });
            for (const id of ids) {
                const el = document.getElementById(id);
                if (el) observer.observe(el);
            }
        };
        start();
        window.addEventListener("resize", start);
        return () => {
            window.removeEventListener("resize", start);
            observer?.disconnect();
        };
    }

    // Landing scroll-spy (pathname '/' only): landing sections rest at
    // scroll-mt-24 (96px) below the viewport top when anchored, which is
    // below the 56px SiteNav, so the 1px activation line sits at
    // 120-121px, just below that resting top (same line as the setup page).
    $effect(() => {
        if (!landing) {
            activeAnchor = null;
            return;
        }
        const initial = window.location.hash.replace(/^#/, "");
        activeAnchor = LANDING_SECTION_IDS.includes(initial) ? initial : null;
        return observeSections(
            LANDING_SECTION_IDS,
            120,
            (id) => (activeAnchor = id),
        );
    });

    // Keep the setup sheet rows in step with the URL: deep links and
    // hash-only changes never remount the page.
    function syncSetupHash(): void {
        const hash = window.location.hash.replace(/^#/, "");
        if (SETUP_SECTION_IDS.includes(hash)) activeSetupSection = hash;
    }

    // Setup pages scroll-spy for the mobile sheet rows. pathname is read
    // here directly because onSetup stays true across /setup,
    // /setup/run, /setup/build and /setup/help: without it the observer
    // would keep watching nodes from the page we just left. The effect
    // returns the observer cleanup, so each route change disconnects the
    // old observer and its resize listener before the next one starts.
    // 56px SiteNav plus the sticky setup subnav row is about 120px, so
    // the 1px activation line sits at 120-121px, just under both bars.
    $effect(() => {
        const currentPath = pathname;
        if (!(currentPath === "/setup" || currentPath.startsWith("/setup/"))) {
            activeSetupSection = null;
            return;
        }
        // Never read activeSetupSection here: an effect that reads the
        // state it writes would retrigger itself until Svelte's update
        // depth guard fires. Compute the initial value from the URL and
        // the DOM instead.
        const initial = window.location.hash.replace(/^#/, "");
        const firstOnPage =
            SETUP_SECTION_IDS.find((id) => document.getElementById(id)) ?? null;
        // No hash: mark the page's first real section so the sheet row for
        // this page is never dead after a route change.
        activeSetupSection = SETUP_SECTION_IDS.includes(initial)
            ? initial
            : firstOnPage;
        return observeSections(
            SETUP_SECTION_IDS,
            120,
            (id) => (activeSetupSection = id),
        );
    });

    let scrolled = $state(false);
    let sheetOpen = $state(false);
    let navMenuValue = $state("");

    onMount(() => {
        ensureCompanionStatusPolling();
        syncSetupHash();
        window.addEventListener("hashchange", syncSetupHash);
        const onScroll = () => {
            scrolled = window.scrollY > 8;
        };
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => {
            window.removeEventListener("scroll", onScroll);
            window.removeEventListener("hashchange", syncSetupHash);
        };
    });
</script>

<header
    class="sticky top-0 z-40 border-b bg-map-page/85 backdrop-blur transition-[border-color,box-shadow] duration-200 {scrolled
        ? 'border-map-line shadow-[0_8px_24px_rgba(12,35,28,0.12)]'
        : 'border-map-hair'}"
>
    <div class="mx-auto flex h-14 w-full max-w-[1240px] items-center gap-2 px-4 sm:px-6">
        <a
            href="/"
            class={`inline-flex min-h-11 shrink-0 items-center gap-2 text-base font-semibold focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none ${landing ? "rounded-md bg-emerald-50 px-2 text-emerald-800 dark:bg-pine-800 dark:text-emerald-200" : "rounded-md px-1.5"}`}
            aria-current={landing ? "page" : undefined}
        >
            <img
                src={favicon}
                alt=""
                aria-hidden="true"
                class="size-6 shrink-0"
            />
            Stepwise
        </a>

        <NavigationMenu.Root
            viewport={false}
            value={navMenuValue}
            onValueChange={(next) => (navMenuValue = next)}
            aria-label="Site"
            class="ml-1 hidden max-w-none flex-none justify-start md:flex"
        >
            <NavigationMenu.List class="gap-1">
                <NavigationMenu.Item openOnHover={false}>
                    <NavigationMenu.Trigger
                        aria-current={onLearn ? "page" : undefined}
                        class={cn("min-h-11 px-2", learnActive && ACTIVE_PILL)}
                    >
                        Learn
                    </NavigationMenu.Trigger>
                    <NavigationMenu.Content class="z-50 md:w-56">
                        <ul class="flex flex-col gap-0.5">
                            <li>
                                <Button
                                    type="button"
                                    onclick={() => {
                                        navMenuValue = "";
                                        openStartPicker();
                                    }}
                                    class="flex min-h-11 w-full items-center rounded-md px-2 py-1.5 text-left text-sm font-medium  focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
                                >
                                    Start a lesson
                                </Button>
                            </li>
                            <li>
                                <NavigationMenu.Link
                                    href="/lessons"
                                    aria-current={pathname === "/lessons"
                                        ? "page"
                                        : undefined}
                                    class={cn(
                                        "w-full px-2 py-1.5",
                                        pathname === "/lessons" && ACTIVE_PILL,
                                    )}
                                >
                                    All lessons
                                </NavigationMenu.Link>
                            </li>
                            <li>
                                <NavigationMenu.Link
                                    href="/setup/build"
                                    aria-current={pathname === "/setup/build" ||
                                    pathname.startsWith("/setup/build/")
                                        ? "page"
                                        : undefined}
                                    class={cn(
                                        "w-full px-2 py-1.5",
                                        (pathname === "/setup/build" ||
                                            pathname.startsWith(
                                                "/setup/build/",
                                            )) &&
                                            ACTIVE_PILL,
                                    )}
                                >
                                    Add a lesson with AI
                                </NavigationMenu.Link>
                            </li>
                            <li
                                aria-hidden="true"
                                class="my-1 border-t border-neutral-200 dark:border-pine-800"
                            ></li>
                            <li
                                class="px-2 pt-1 pb-1 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300"
                            >
                                Tracks
                            </li>
                            {#each tracks as track (track.id)}
                                <li>
                                    <NavigationMenu.Link
                                        href={"/" + track.id}
                                        aria-current={trackPathActive(track.id)
                                            ? "page"
                                            : undefined}
                                        class={cn(
                                            "w-full px-2 py-1.5",
                                            trackPathActive(track.id) &&
                                                ACTIVE_PILL,
                                        )}
                                    >
                                        {track.title}
                                    </NavigationMenu.Link>
                                </li>
                            {/each}
                        </ul>
                    </NavigationMenu.Content>
                </NavigationMenu.Item>
                <NavigationMenu.Item>
                    <NavigationMenu.Link
                        href="/setup"
                        aria-current={onSetup ? "page" : undefined}
                        class={navigationMenuTriggerStyle({
                            class: cn("min-h-11 px-2", onSetup && ACTIVE_PILL),
                        })}
                    >
                        Setup
                    </NavigationMenu.Link>
                </NavigationMenu.Item>
                <NavigationMenu.Item>
                    <NavigationMenu.Link
                        href="/dashboard"
                        aria-current={onDashboard ? "page" : undefined}
                        class={navigationMenuTriggerStyle({
                            class: cn(
                                "min-h-11 px-2",
                                onDashboard && ACTIVE_PILL,
                            ),
                        })}
                    >
                        Dashboard
                    </NavigationMenu.Link>
                </NavigationMenu.Item>
            </NavigationMenu.List>
        </NavigationMenu.Root>

        <div class="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            <a
                href="/dashboard#companion-settings"
                aria-label={companionAriaLabel}
                onclick={onCompanionClick}
                class="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-neutral-300 px-2 text-sm font-medium text-neutral-700 hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none sm:px-3 dark:border-input dark:text-neutral-200"
            >
                <span
                    aria-hidden="true"
                    class={`size-2.5 shrink-0 rounded-full ${companionStatusDotClass(companionStatus.kind)}`}
                ></span>
                <span class="hidden sm:inline">Companion</span>
            </a>
            <span
                class="hidden items-center lg:inline-flex [&_button]:min-h-11 [&_button]:px-1.5"
            >
                <ThemeToggle />
            </span>
            {#if !onLearn}
                <Button
                    variant="default"
                    type="button"
                    onclick={() => openStartPicker()}
                    class="hidden min-h-11 items-center rounded-md px-3.5 text-sm font-medium whitespace-nowrap shadow-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none md:inline-flex"
                >
                    Choose a language
                </Button>
            {/if}

            <Sheet.Root bind:open={sheetOpen}>
                <Sheet.Trigger
                    aria-label="Open menu"
                    class="inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-neutral-300 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none [-webkit-tap-highlight-color:transparent] lg:hidden dark:border-input"
                >
                    <MenuIcon class="size-5" aria-hidden="true" />
                    <span class="sr-only">Open menu</span>
                </Sheet.Trigger>
                <Sheet.Content
                    side="right"
                    class="w-[85vw] max-w-72 gap-0 overscroll-contain p-0"
                >
                    <Sheet.Header
                        class="border-b border-neutral-200 px-4 py-3 text-left dark:border-pine-800"
                    >
                        <Sheet.Title>Menu</Sheet.Title>
                        <Sheet.Description class="sr-only">
                            Site navigation links and theme.
                        </Sheet.Description>
                    </Sheet.Header>
                    <nav
                        aria-label="Site mobile"
                        class="flex flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-3 py-3"
                    >
                        <a
                            href="/dashboard#companion-settings"
                            aria-label={companionAriaLabel}
                            onclick={() => {
                                sheetOpen = false;
                                onCompanionClick();
                            }}
                            class={`${sheetLinkClass(false)} gap-2`}
                        >
                            <span
                                aria-hidden="true"
                                class={`size-2.5 shrink-0 rounded-full ${companionStatusDotClass(companionStatus.kind)}`}
                            ></span>
                            <span>
                                Companion: {companionStatusPhrase(
                                    companionStatus.kind,
                                )}
                            </span>
                        </a>

                        <p
                            class="px-3 pt-4 pb-1 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300"
                        >
                            Learn
                        </p>
                        <Button
                            variant="ghost"
                            type="button"
                            onclick={() => {
                                sheetOpen = false;
                                openStartPicker();
                            }}
                            class={`${sheetLinkClass(false)} w-full justify-start hover:bg-muted focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none`}
                        >
                            Start a lesson
                        </Button>
                        <a
                            href="/lessons"
                            aria-current={pathname === "/lessons"
                                ? "page"
                                : undefined}
                            onclick={() => (sheetOpen = false)}
                            class={sheetLinkClass(pathname === "/lessons")}
                        >
                            All lessons
                        </a>
                        <a
                            href="/setup/build"
                            aria-current={pathname === "/setup/build" ||
                            pathname.startsWith("/setup/build/")
                                ? "page"
                                : undefined}
                            onclick={() => (sheetOpen = false)}
                            class={sheetLinkClass(
                                pathname === "/setup/build" ||
                                    pathname.startsWith("/setup/build/"),
                            )}
                        >
                            Add a lesson with AI
                        </a>
                        {#each tracks as track (track.id)}
                            <a
                                href={"/" + track.id}
                                aria-current={trackPathActive(track.id)
                                    ? "page"
                                    : undefined}
                                onclick={() => (sheetOpen = false)}
                                class={sheetLinkClass(
                                    trackPathActive(track.id),
                                )}
                            >
                                {track.title}
                            </a>
                        {/each}
                        {#if landing}
                            <p
                                class="px-3 pt-3 pb-1 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300"
                            >
                                On this page
                            </p>
                            {#each onThisPageLinks as link (link.href)}
                                <a
                                    href={link.href}
                                    aria-current={isAnchorActive(link.href)
                                        ? "true"
                                        : undefined}
                                    onclick={() => {
                                        sheetOpen = false;
                                        activeAnchor = sectionIdFromHref(
                                            link.href,
                                        );
                                    }}
                                    class={sheetLinkClass(
                                        isAnchorActive(link.href),
                                    )}
                                >
                                    {link.label}
                                </a>
                            {/each}
                        {/if}

                        <p
                            class="px-3 pt-4 pb-1 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300"
                        >
                            Setup
                        </p>
                        <a
                            href="/setup"
                            aria-current={onSetup ? "page" : undefined}
                            onclick={() => (sheetOpen = false)}
                            class={sheetLinkClass(onSetup)}
                        >
                            Setup
                        </a>
                        {#if onSetup}
                            {#each setupLinks as link (link.href)}
                                <a
                                    href={link.href}
                                    aria-current={activeSetupSection ===
                                    sectionIdFromHref(link.href)
                                        ? "true"
                                        : undefined}
                                    onclick={() => {
                                        sheetOpen = false;
                                        activeSetupSection = sectionIdFromHref(
                                            link.href,
                                        );
                                    }}
                                    class={sheetLinkClass(
                                        activeSetupSection ===
                                            sectionIdFromHref(link.href),
                                    )}
                                >
                                    {link.label}
                                </a>
                            {/each}
                        {/if}

                        <p
                            class="px-3 pt-4 pb-1 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300"
                        >
                            Dashboard
                        </p>
                        <a
                            href="/dashboard"
                            aria-current={onDashboard ? "page" : undefined}
                            onclick={() => (sheetOpen = false)}
                            class={sheetLinkClass(onDashboard)}
                        >
                            Dashboard
                        </a>

                        <div
                            class="mt-4 border-t border-neutral-200 pt-3 dark:border-pine-800"
                        >
                            <a
                                href="/about"
                                aria-current={pathname === "/about"
                                    ? "page"
                                    : undefined}
                                onclick={() => (sheetOpen = false)}
                                class="inline-flex min-h-11 items-center px-3 text-sm text-neutral-500 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400"
                            >
                                About
                            </a>
                        </div>

                        <div
                            class="mt-2 flex items-center justify-between gap-3 px-3 pb-1"
                        >
                            <span
                                class="text-sm text-neutral-500 dark:text-neutral-400"
                            >
                                Theme
                            </span>
                            <ThemeToggle />
                        </div>
                    </nav>
                    {#if !onLearn}
                        <Sheet.Footer
                            class="border-t border-neutral-200 px-4 py-3 dark:border-pine-800"
                        >
                            <Button
                                variant="default"
                                type="button"
                                onclick={() => {
                                    sheetOpen = false;
                                    openStartPicker();
                                }}
                                class="inline-flex min-h-11 w-full items-center justify-center rounded-md px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
                            >
                                Choose a language
                            </Button>
                        </Sheet.Footer>
                    {/if}
                </Sheet.Content>
            </Sheet.Root>
        </div>
    </div>
</header>

<StartPickerDialog {tracks} />

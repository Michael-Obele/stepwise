<script lang="ts">
    import { onMount } from "svelte";
    import DemoCard from "../lib/components/landing/DemoCard.svelte";
    import SiteFooter from "../lib/components/landing/SiteFooter.svelte";
    import TextHighlighter from "../lib/components/landing/TextHighlighter.svelte";
    import ScrambleIn from "../lib/components/landing/ScrambleIn.svelte";
    import Reveal from "../lib/components/landing/Reveal.svelte";
    import NumberTicker from "../lib/components/landing/NumberTicker.svelte";
    import LanguageMarquee from "../lib/components/landing/LanguageMarquee.svelte";
    import * as Carousel from "../lib/components/ui/carousel/index.js";
    import type { CarouselAPI } from "../lib/components/ui/carousel/context.js";
    import BookOpenIcon from "@lucide/svelte/icons/book-open";
    import TerminalIcon from "@lucide/svelte/icons/terminal";
    import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
    import SparklesIcon from "@lucide/svelte/icons/sparkles";
    import FlagIcon from "@lucide/svelte/icons/flag";
    import { AnimatedList } from "../lib/components/magic/animated-list/index.js";
    import { WordRotate } from "../lib/components/magic/word-rotate/index.js";
    import { HeroVideoDialog } from "#lib/components/magic/hero-video-dialog/index.js";
    import { reducedMotion as effectiveReducedMotion } from "../lib/components/landing/reducedMotion.svelte.js";
    import {
        activityByLesson,
        nextLessonInOrder,
        pickContinueLesson,
        recentFinishedLessons,
    } from "../lib/progress/logic";
    import {
        type AnswerRecord,
        type FinishedRecord,
        type ReducedMotion,
    } from "../lib/progress/exportImport";
    import {
        loadProgress,
        putReducedMotion,
    } from "../lib/progress/store";
    import SavingStatus from "../lib/components/SavingStatus.svelte";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();

    interface SearchEntry {
        lessonKey: string;
        trackId: string;
        trackTitle: string;
        lessonId: string;
        title: string;
        moduleTitle: string;
        moduleOutcome: string;
        conceptTitle: string;
        snippet: string;
        say: string;
    }

    let mounted = $state(false);
    let finishedRecords = $state<FinishedRecord[]>([]);
    let answerRecords = $state<AnswerRecord[]>([]);
    let storageError = $state("");
    let reducedMotion = $state<ReducedMotion>("system");
    const motionOptions: Array<{ value: ReducedMotion; label: string }> = [
        { value: "system", label: "System" },
        { value: "reduce", label: "Reduce" },
        { value: "full", label: "Full" },
    ];

    let searchQuery = $state("");
    let searchIndex = $state<SearchEntry[]>([]);
    let searchError = $state("");
    let searchLoading = $state(true);
    let searchStarted = $state(false);
    let activeResult = $state(0);

    let installCopiedId = $state("");
    let installCopyFailed = $state(false);

    const finishedKeys = $derived(new Set(finishedRecords.map((f) => f.id)));
    const activity = $derived(activityByLesson(finishedRecords, answerRecords));
    const continueLesson = $derived(
        mounted
            ? pickContinueLesson(data.catalogLessons, finishedKeys, activity)
            : undefined,
    );
    const nextByTrack = $derived.by(() => {
        const map = new Map<string, (typeof data.catalogLessons)[number]>();
        if (!mounted) return map;
        for (const track of data.tracks) {
            const next = nextLessonInOrder(
                data.catalogLessons.filter((l) => l.trackId === track.id),
                finishedKeys,
            );
            if (next) map.set(track.id, next);
        }
        return map;
    });
    const recentFinished = $derived(
        recentFinishedLessons(finishedRecords, data.catalogLessons, 5),
    );
    // AnimatedList prepends each next item, so feed it oldest-first; its
    // final order is the reverse, matching recentFinished (newest-first).
    const animatedRecentFinished = $derived(
        [...recentFinished]
            .reverse()
            .map((lesson) => ({
                ...lesson,
                id: lesson.trackId + "/" + lesson.lessonId,
            })),
    );
    // Effective reduced motion (dataset + OS media; plain while undecided)
    // gates both ambient animations (WordRotate, AnimatedList).
    const motionReduced = $derived(effectiveReducedMotion() !== false);
    const searchMatches = $derived.by(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return [];
        const terms = q.split(/\s+/);
        return searchIndex.filter((e) => {
            const haystack = [
                e.title,
                e.trackTitle,
                e.lessonKey,
                e.moduleTitle,
                e.moduleOutcome,
                e.conceptTitle,
                e.say,
            ]
                .join(" ")
                .toLowerCase();
            return terms.every((t) => haystack.includes(t));
        });
    });
    const searchResults = $derived(searchMatches.slice(0, 20));

    const totalLessons = $derived(data.catalogLessons.length);
    const heroTrackWords = $derived(data.tracks.map((t) => t.title));
    const heroTrackWordsDotted = $derived(heroTrackWords.map((w) => w + "."));
    const heroTrackWordsLabel = $derived.by(() => {
        if (heroTrackWords.length <= 1) return heroTrackWords[0] ?? "";
        if (heroTrackWords.length === 2)
            return heroTrackWords[0] + " or " + heroTrackWords[1];
        return (
            heroTrackWords.slice(0, -1).join(", ") +
            ", or " +
            heroTrackWords.at(-1)
        );
    });
    const heroEyebrow = $derived(
        [...data.tracks.map((t) => t.title), "any language"].join(" · "),
    );
    const trackStatusLabel = $derived.by(() => {
        const joinNames = (names: string[]): string => {
            if (names.length <= 1) return names[0] ?? "";
            if (names.length === 2) return names[0] + " and " + names[1];
            return names.slice(0, -1).join(", ") + ", and " + names.at(-1);
        };
        const completeNames = data.tracks
            .filter((t) => trackLessonCount(t.id) >= 40)
            .map((t) => t.title);
        const starterNames = data.tracks
            .filter((t) => trackLessonCount(t.id) < 40)
            .map((t) => t.title);
        const parts: string[] = [];
        if (completeNames.length > 0)
            parts.push(joinNames(completeNames) + " complete");
        if (starterNames.length > 0) {
            const starterClauses = starterNames.map((name) => {
                const track = data.tracks.find((t) => t.title === name);
                const count = track ? trackLessonCount(track.id) : 0;
                return name + " sample pack (" + count + " lessons)";
            });
            parts.push(starterClauses.join(", "));
        }
        return parts.join(", ");
    });
    const marqueeItems = $derived([
        ...data.tracks.map((t) => t.title),
        "Any language",
    ]);
    const totalModules = $derived(
        data.tracks.reduce((sum, t) => sum + t.modules.length, 0),
    );
    // Showcase screenshots live in static/showcase. "available" mirrors
    // whether the file exists on disk, so a missing file renders a
    // text-only tile instead of a broken image.
    const showcaseTiles = [
        {
            image: "/showcase/crop-predict.png",
            available: true,
            icon: BookOpenIcon,
            title: "Read, predict, check",
            sentence:
                "Lessons open with a short read. Predict is the first task in almost every lesson.",
        },
        {
            image: "/showcase/crop-run.png",
            available: true,
            icon: TerminalIcon,
            title: "Run it on your machine",
            sentence:
                "Code runs through the companion or a local copy; a deployed copy alone cannot run code steps.",
        },
        {
            image: "/showcase/crop-edit.png",
            available: true,
            icon: CircleCheckIcon,
            title: "Write code, get it checked",
            sentence:
                "Fill in missing lines or write from scratch. Tests on your machine check your work.",
        },
        {
            image: "/showcase/crop-ai.png",
            available: true,
            icon: SparklesIcon,
            title: "Ask AI about your code",
            sentence:
                "Stuck on a step? Ask AI about it. You bring your own API key.",
        },
        {
            image: "/showcase/crop-finish.png",
            available: true,
            icon: FlagIcon,
            title: "Finish and move on",
            sentence:
                "Finish a lesson and pick up the next concept in the track.",
        },
    ];
    let carouselApi = $state<CarouselAPI | undefined>(undefined);
    let carouselIndex = $state(0);
    $effect(() => {
        const api = carouselApi;
        if (!api) return;
        const updateIndex = () => {
            carouselIndex = api.selectedScrollSnap();
        };
        updateIndex();
        api.on("select", updateIndex);
        return () => {
            api.off("select", updateIndex);
        };
    });
    function conceptTitle(trackId: string, conceptId: string): string {
        return (
            data.catalogConcepts.find(
                (c) => c.trackId === trackId && c.conceptId === conceptId,
            )?.title ?? conceptId
        );
    }
    function trackOf(trackId: string): string {
        return data.tracks.find((t) => t.id === trackId)?.title ?? trackId;
    }
    function trackLessonCount(trackId: string): number {
        return data.catalogLessons.filter((l) => l.trackId === trackId).length;
    }
    function trackFinishedCount(trackId: string): number {
        return data.catalogLessons.filter(
            (l) =>
                l.trackId === trackId &&
                finishedKeys.has(l.trackId + "/" + l.lessonId),
        ).length;
    }
    function lessonHref(trackId: string, lessonId: string): string {
        return "/learn/" + trackId + "/" + lessonId;
    }

    async function refreshProgress(): Promise<void> {
        const progress = await loadProgress();
        finishedRecords = progress.finished;
        answerRecords = progress.answers;
        const motion = progress.settings.find(
            (s) => s.id === "reducedMotion",
        )?.reducedMotion;
        if (motion) {
            reducedMotion = motion;
            document.documentElement.dataset.motion = motion;
        } else {
            // Import without a motion setting (or none saved yet): fall back to
            // the system default in this session too, matching the import copy.
            reducedMotion = "system";
            document.documentElement.dataset.motion = "system";
        }
    }

    onMount(async () => {
        // Restore the landing search from this browser session (session
        // scoped on purpose: a new browser session starts clean). Only
        // fills an untouched query, so typing can never be clobbered.
        try {
            const savedSearch =
                typeof sessionStorage === "undefined"
                    ? null
                    : sessionStorage.getItem("stepwise:landing-search");
            if (savedSearch && !searchQuery) searchQuery = savedSearch;
        } catch {
            // Storage unavailable: search simply starts empty.
        }
        try {
            await refreshProgress();
        } catch {
            storageError =
                "Progress cannot be saved in this browser (IndexedDB unavailable). Lessons still work.";
        }
        mounted = true;
        // A restored query needs its index now; an empty search stays lazy
        // until the input is focused or typed in (see loadSearchIndex).
        if (searchQuery.trim()) void loadSearchIndex();
    });

    async function loadSearchIndex(): Promise<void> {
        if (searchStarted) return;
        searchStarted = true;
        searchLoading = true;
        searchError = "";
        try {
            const res = await fetch("/api/search-index");
            if (!res.ok) throw new Error("status " + res.status);
            searchIndex = (await res.json()) as SearchEntry[];
        } catch {
            searchStarted = false;
            searchError =
                "Search index could not load. Track pages below still list every lesson.";
        } finally {
            searchLoading = false;
        }
    }

    function handleSearchKeydown(event: KeyboardEvent): void {
        if (event.key === "ArrowDown" && searchResults.length > 0) {
            event.preventDefault();
            activeResult = Math.min(activeResult + 1, searchResults.length - 1);
        } else if (event.key === "ArrowUp" && searchResults.length > 0) {
            event.preventDefault();
            activeResult = Math.max(activeResult - 1, 0);
        } else if (event.key === "Enter") {
            const result = searchResults[activeResult];
            if (result) {
                event.preventDefault();
                window.location.href = lessonHref(
                    result.trackId,
                    result.lessonId,
                );
            }
        }
    }

    function applyMotion(value: ReducedMotion): void {
        reducedMotion = value;
        document.documentElement.dataset.motion = value;
        void putReducedMotion(value).catch(() => {});
    }

    async function copyInstallCommand(id: string, text: string): Promise<void> {
        try {
            await navigator.clipboard.writeText(text);
            installCopiedId = id;
            installCopyFailed = false;
        } catch {
            installCopiedId = "";
            installCopyFailed = true;
        }
    }

</script>

<svelte:head>
    <title>Stepwise: learn any language by running code</title>
    <meta
        name="description"
        content="Complete Dart, Go, and Rust tracks today, plus a 3-lesson Python sample pack and generated packs for the next language. You predict what code does, then run it on your machine with the companion or a local copy; a deployed copy without the companion cannot run code steps. No accounts."
    />
</svelte:head>

<main class="w-full">
    <div class="mx-auto w-full max-w-6xl px-4">
        {#if storageError}
            <p
                class="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
                role="alert"
            >
                {storageError}
            </p>
        {/if}
    </div>

    <section
        aria-labelledby="hero-heading"
        class="w-full relative overflow-clip pt-8 sm:pt-10 lg:pt-6 pb-10 sm:pb-12 bg-[radial-gradient(ellipse_65%_55%_at_78%_18%,rgba(167,243,208,0.40),transparent_70%)] dark:bg-[radial-gradient(ellipse_65%_55%_at_78%_18%,rgba(16,185,129,0.12),transparent_70%)]"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <div
                class="relative grid gap-x-8 gap-y-8 sm:gap-y-10 lg:grid-cols-2 lg:gap-x-12"
            >
                <Reveal class="relative lg:col-start-1 lg:self-start">
                    <p
                        class="text-xs font-semibold tracking-widest text-emerald-800 uppercase dark:text-emerald-300"
                    >
                        {heroEyebrow}
                    </p>
                    <h1
                        id="hero-heading"
                        class="mt-3 text-4xl leading-[1.02] font-semibold tracking-tight text-balance sm:text-5xl"
                    >
                        We distilled coding from AI models into <TextHighlighter>
                            click-through lessons
                        </TextHighlighter>.
                    </h1>
                    <div
                        class="mt-5 max-w-2xl text-lg leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        <span class="block">Learn by predicting what code does, in {#if motionReduced}{heroTrackWordsLabel}.{:else}<div
                                data-word-rotate-track
                                class="inline-flex align-baseline [&>div]:py-0"
                                ><WordRotate
                                    words={heroTrackWordsDotted}
                                    duration={2500}
                                    as="span"
                                    class="inline-block"
                                    motionProps={{
                                        initial: { opacity: 0, y: -14 },
                                        animate: { opacity: 1, y: 0 },
                                        exit: { opacity: 0, y: 14 },
                                        transition: { duration: 0.12, ease: "easeOut" },
                                    }}
                                /></div
                            >{/if}</span> {totalLessons} lessons
                        across {data.tracks.length} tracks today:
                        {trackStatusLabel}. Stepwise can learn any language next.
                        <span class="hidden sm:inline"
                            >With the companion (a helper app on your computer) or a local
                            copy, your machine runs the code and it never reaches us. A
                            deployed copy without the companion cannot run code steps.</span
                        >
                    </div>
                    <div class="mt-6 flex flex-wrap gap-3">
                        {#if mounted && continueLesson && (finishedKeys.size > 0 || answerRecords.length > 0)}
                            <a
                                href={lessonHref(
                                    continueLesson.trackId,
                                    continueLesson.lessonId,
                                )}
                                class="inline-flex min-h-11 items-center rounded-full bg-neutral-900 px-6 py-3 font-medium text-white shadow-sm transition-transform duration-150 ease-out hover:bg-neutral-800 motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
                            >
                                Continue: {continueLesson.title}
                            </a>
                        {:else}
                            <a
                                href="/learn/go/01-hello"
                                class="inline-flex min-h-11 items-center rounded-full bg-neutral-900 px-6 py-3 font-medium text-white shadow-sm transition-transform duration-150 ease-out hover:bg-neutral-800 motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
                            >
                                Start lesson 1
                            </a>
                        {/if}
                        <a
                            href="/guide#install"
                            class="inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-6 py-3 font-medium hover:border-emerald-600 transition-transform duration-150 ease-out motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500"
                        >
                            How code runs on your machine
                        </a>
                    </div>
                </Reveal>
                <Reveal
                    class="relative lg:col-start-2 lg:row-start-1 lg:self-start"
                >
                    <div class="rounded-3xl">
                        <DemoCard
                            highlightedCode={data.demoHighlightedCode ?? undefined}
                        />
                    </div>
                </Reveal>
            </div>
            <dl
                class="relative mt-10 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-neutral-200 pt-5 sm:grid-cols-4 dark:border-pine-800"
                aria-label="Stepwise in numbers"
            >
                <div class="flex items-baseline gap-x-2">
                    <dt class="text-sm text-neutral-500 dark:text-neutral-400">
                        Lessons
                    </dt>
                    <dd
                        class="text-lg font-semibold tabular-nums text-neutral-600 dark:text-neutral-300"
                    >
                        <NumberTicker value={totalLessons} />
                    </dd>
                </div>
                <div class="flex items-baseline gap-x-2">
                    <dt class="text-sm text-neutral-500 dark:text-neutral-400">
                        Modules
                    </dt>
                    <dd
                        class="text-lg font-semibold tabular-nums text-neutral-600 dark:text-neutral-300"
                    >
                        <NumberTicker value={totalModules} />
                    </dd>
                </div>
                <div class="flex items-baseline gap-x-2">
                    <dt class="text-sm text-neutral-500 dark:text-neutral-400">
                        Languages
                    </dt>
                    <dd
                        class="text-lg font-semibold tabular-nums text-neutral-600 dark:text-neutral-300"
                    >
                        <NumberTicker value={data.tracks.length} />
                    </dd>
                </div>
                <div class="flex items-baseline gap-x-2">
                    <dt class="text-sm text-neutral-500 dark:text-neutral-400">
                        Accounts
                    </dt>
                    <dd
                        class="text-lg font-semibold tabular-nums text-neutral-600 dark:text-neutral-300"
                    >
                        <NumberTicker value={0} />
                    </dd>
                </div>
            </dl>
        </div>
    </section>

    <LanguageMarquee items={marqueeItems} />

    <section
        id="showcase"
        aria-labelledby="showcase-heading"
        class="w-full scroll-mt-24 pt-12 sm:pt-16"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <Reveal class="max-w-[42rem]">
                <h2
                    id="showcase-heading"
                    class="text-3xl font-semibold tracking-tight sm:text-4xl"
                >
                    Answer, run, check. On your machine.
                </h2>
                <p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">
                    {totalLessons} lessons across {data.tracks.length} tracks, with
                    15 step types. Code runs on your machine; AI needs your own key.
                </p>
            </Reveal>
            <Carousel.Root
                opts={{ align: "start", loop: false }}
                setApi={(api) => (carouselApi = api)}
                aria-label="Stepwise lesson screenshots"
                class="mt-6 sm:mt-8"
            >
                <Carousel.Content class="-ms-6">
                    {#each showcaseTiles as tile (tile.image)}
                        {@const TileIcon = tile.icon}
                        <Carousel.Item
                            class="basis-full ps-6 sm:basis-1/2 lg:basis-1/3"
                        >
                            <article
                                class="h-full rounded-3xl border border-neutral-200 bg-white p-3 shadow-sm dark:border-pine-800 dark:bg-pine-900"
                            >
                                <div
                                    class="flex items-center justify-center overflow-hidden rounded-2xl bg-neutral-50 dark:bg-pine-950 {tile.image ===
                                    '/showcase/crop-ai.png'
                                        ? 'aspect-[4/3]'
                                        : 'aspect-[16/10]'}"
                                >
                                    {#if tile.available}
                                        <img
                                            src={tile.image}
                                            alt={tile.title}
                                            loading="lazy"
                                            class="h-full w-full object-cover {tile.image ===
                                            '/showcase/crop-ai.png'
                                                ? 'aspect-[4/3]'
                                                : 'aspect-[16/10]'}"
                                        />
                                    {:else}
                                        <span
                                            class="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 dark:bg-pine-800 dark:text-emerald-300"
                                        >
                                            <TileIcon class="h-8 w-8" aria-hidden="true" />
                                        </span>
                                    {/if}
                                </div>
                                <h3 class="mt-4 text-xl font-semibold">{tile.title}</h3>
                                <p
                                    class="mt-1 leading-relaxed text-neutral-600 dark:text-neutral-400"
                                >
                                    {tile.sentence}
                                </p>
                            </article>
                        </Carousel.Item>
                    {/each}
                </Carousel.Content>
                <div class="mt-4 flex items-center gap-3">
                    <Carousel.Previous
                        class="static inset-y-auto start-auto my-0 inline-flex min-h-11 min-w-11"
                    />
                    <p
                        aria-live="polite"
                        class="text-sm text-neutral-600 tabular-nums dark:text-neutral-400"
                    >
                        {carouselIndex + 1} / {showcaseTiles.length}
                    </p>
                    <Carousel.Next
                        class="static inset-y-auto end-auto my-0 inline-flex min-h-11 min-w-11"
                    />
                </div>
            </Carousel.Root>
            <figure class="mt-8 sm:mt-10">
                <HeroVideoDialog
                    videoSrc="/showcase/demo-lesson.webm"
                    thumbnailSrc="/showcase/crop-predict.png"
                    thumbnailAlt="Watch a full lesson being answered on a phone"
                    animationStyle="fade"
                    class="overflow-hidden rounded-3xl border border-neutral-200 shadow-sm dark:border-pine-800 [&>button]:block [&>button]:w-full [&_img]:block"
                />
                <p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">
                    One lesson from start to finish: predict, run, write code, check. 58 seconds.
                </p>
            </figure>
        </div>
    </section>

    <section
        id="any-language"
        aria-labelledby="any-language-heading"
        class="w-full scroll-mt-24 pt-12 sm:pt-16"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <Reveal class="max-w-[42rem]">
                <p
                    class="text-xs font-semibold tracking-widest text-emerald-800 uppercase dark:text-emerald-300"
                >
                    New language packs
                </p>
                <h2
                    id="any-language-heading"
                    class="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl"
                >
                    Any language, not only these tracks
                </h2>
                <p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">
                    The next language comes as a pack you make.
                </p>
            </Reveal>
            <div
                class="mt-6 border-b border-neutral-200 sm:mt-8 dark:border-pine-800"
            >
                <Reveal>
                    <div
                        class="grid grid-cols-[3.5rem_1fr] gap-x-4 border-t border-neutral-200 py-8 sm:grid-cols-[5rem_1fr] sm:gap-x-8 sm:py-10 dark:border-pine-800"
                    >
                        <span
                            aria-hidden="true"
                            class="text-4xl leading-none font-semibold tracking-tight text-transparent tabular-nums select-none bg-gradient-to-br from-emerald-400 to-teal-600 bg-clip-text sm:text-6xl dark:from-emerald-500 dark:to-teal-700"
                        >
                            01
                        </span>
                        <div>
                            <p
                                class="text-xs font-semibold tracking-widest text-emerald-800 uppercase dark:text-emerald-300"
                            >
                                Step 1
                            </p>
                            <h3 class="mt-2 text-xl font-semibold sm:text-2xl">
                                Pick a language
                            </h3>
                            <p
                                class="mt-3 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                            >
                                Dart, Go, and Rust are complete. Python is a
                                3-lesson sample pack.
                            </p>
                        </div>
                    </div>
                </Reveal>
                <Reveal delay={80}>
                    <div
                        class="grid grid-cols-[3.5rem_1fr] gap-x-4 border-t border-neutral-200 py-8 sm:grid-cols-[5rem_1fr] sm:gap-x-8 sm:py-10 dark:border-pine-800"
                    >
                        <span
                            aria-hidden="true"
                            class="text-4xl leading-none font-semibold tracking-tight text-transparent tabular-nums select-none bg-gradient-to-br from-emerald-400 to-teal-600 bg-clip-text sm:text-6xl dark:from-emerald-500 dark:to-teal-700"
                        >
                            02
                        </span>
                        <div>
                            <p
                                class="text-xs font-semibold tracking-widest text-emerald-800 uppercase dark:text-emerald-300"
                            >
                                Step 2
                            </p>
                            <h3 class="mt-2 text-xl font-semibold sm:text-2xl">
                                Tell an AI what to teach
                            </h3>
                            <p
                                class="mt-3 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                            >
                                Copy the prompt or <a
                                    href="/build-curriculum-skill.md"
                                    download
                                    class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                                >
                                    download the skill file
                                </a>
                                from the
                                <a
                                    href="/guide#build-with-ai"
                                    class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                                >
                                    guide
                                </a>. Any AI chat can use it; it returns one pack file.
                            </p>
                        </div>
                    </div>
                </Reveal>
                <Reveal delay={160}>
                    <div
                        class="grid grid-cols-[3.5rem_1fr] gap-x-4 border-t border-neutral-200 py-8 sm:grid-cols-[5rem_1fr] sm:gap-x-8 sm:py-10 dark:border-pine-800"
                    >
                        <span
                            aria-hidden="true"
                            class="text-4xl leading-none font-semibold tracking-tight text-transparent tabular-nums select-none bg-gradient-to-br from-emerald-400 to-teal-600 bg-clip-text sm:text-6xl dark:from-emerald-500 dark:to-teal-700"
                        >
                            03
                        </span>
                        <div>
                            <p
                                class="text-xs font-semibold tracking-widest text-emerald-800 uppercase dark:text-emerald-300"
                            >
                                Step 3
                            </p>
                            <h3 class="mt-2 text-xl font-semibold sm:text-2xl">
                                Import the file and learn
                            </h3>
                            <p
                                class="mt-3 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                            >
                                Upload the pack on your <a
                                    href="/dashboard#import-curriculum"
                                    class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                                >
                                    dashboard
                                </a>. Reload your local copy; the lessons appear.
                            </p>
                            <p
                                class="mt-2 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                            >
                                A deployed copy needs a rebuild before packs
                                appear. Import checks shape only; run the checker
                                in a local clone to prove code compiles and
                                passes its tests.
                            </p>
                        </div>
                    </div>
                </Reveal>
            </div>
            <Reveal>
                <p
                    class="mt-6 max-w-3xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
                >
                    Code steps need a runner profile for that toolchain. Until
                    a maintainer adds one, reading steps work. See the <a
                        href="/guide#import"
                        class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                    >
                        guide
                    </a>.
                </p>
            </Reveal>
        </div>
    </section>

    <section
        id="how"
        aria-labelledby="how-heading"
        class="w-full bg-emerald-50/70 dark:bg-pine-900 scroll-mt-24 pt-12 sm:pt-16"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <Reveal>
                <h2
                    id="how-heading"
                    class="text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl"
                >
                    <ScrambleIn text="How a lesson works" />
                </h2>
                <p
                    class="mt-4 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                >
                    See, predict, then write. Predict is the first task in
                    almost every lesson.
                </p>
            </Reveal>
            <ol
                class="relative mt-10 grid grid-cols-1 gap-8 before:absolute before:top-2 before:bottom-2 before:left-4 before:w-px before:bg-neutral-300 before:content-[''] sm:before:hidden sm:grid-cols-2 sm:gap-x-8 dark:before:bg-pine-700 lg:grid-cols-4 lg:gap-x-6"
            >
                <li
                    class="relative border-t border-neutral-200 pt-6 pl-12 dark:border-pine-800 sm:pl-0"
                >
                    <span
                        aria-hidden="true"
                        class="absolute top-6 left-0 flex size-8 items-center justify-center rounded-full border border-emerald-800/40 bg-emerald-50 text-sm font-semibold tabular-nums text-emerald-800 dark:border-emerald-300/40 dark:bg-pine-900 dark:text-emerald-300 sm:static sm:mb-4"
                    >
                        1
                    </span>
                    <span
                        aria-hidden="true"
                        class="absolute top-6 -right-6 hidden w-6 text-center text-neutral-400 lg:block dark:text-neutral-500"
                    >
                        →
                    </span>
                    <h3 class="text-lg font-semibold sm:text-xl">See it work</h3>
                    <p
                        class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        A short example runs first, with the key lines
                        highlighted.
                    </p>
                </li>
                <li
                    class="relative border-t border-neutral-200 pt-6 pl-12 dark:border-pine-800 sm:pl-0"
                >
                    <span
                        aria-hidden="true"
                        class="absolute top-6 left-0 flex size-8 items-center justify-center rounded-full border border-emerald-800/40 bg-emerald-50 text-sm font-semibold tabular-nums text-emerald-800 dark:border-emerald-300/40 dark:bg-pine-900 dark:text-emerald-300 sm:static sm:mb-4"
                    >
                        2
                    </span>
                    <span
                        aria-hidden="true"
                        class="absolute top-6 -right-6 hidden w-6 text-center text-neutral-400 lg:block dark:text-neutral-500"
                    >
                        →
                    </span>
                    <h3 class="text-lg font-semibold sm:text-xl">
                        Predict what happens
                    </h3>
                    <p
                        class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        Pick what the code will print. The answer tells you
                        why at once.
                    </p>
                </li>
                <li
                    class="relative border-t border-neutral-200 pt-6 pl-12 dark:border-pine-800 sm:pl-0"
                >
                    <span
                        aria-hidden="true"
                        class="absolute top-6 left-0 flex size-8 items-center justify-center rounded-full border border-emerald-800/40 bg-emerald-50 text-sm font-semibold tabular-nums text-emerald-800 dark:border-emerald-300/40 dark:bg-pine-900 dark:text-emerald-300 sm:static sm:mb-4"
                    >
                        3
                    </span>
                    <span
                        aria-hidden="true"
                        class="absolute top-6 -right-6 hidden w-6 text-center text-neutral-400 lg:block dark:text-neutral-500"
                    >
                        →
                    </span>
                    <h3 class="text-lg font-semibold sm:text-xl">
                        Write code yourself
                    </h3>
                    <p
                        class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        Fill in lines or write from scratch. Tests on your
                        machine check it at once.
                    </p>
                </li>
                <li
                    class="relative border-t border-neutral-200 pt-6 pl-12 dark:border-pine-800 sm:pl-0"
                >
                    <span
                        aria-hidden="true"
                        class="absolute top-6 left-0 flex size-8 items-center justify-center rounded-full border border-emerald-800/40 bg-emerald-50 text-sm font-semibold tabular-nums text-emerald-800 dark:border-emerald-300/40 dark:bg-pine-900 dark:text-emerald-300 sm:static sm:mb-4"
                    >
                        4
                    </span>
                    <h3 class="text-lg font-semibold sm:text-xl">
                        Check and move on
                    </h3>
                    <p
                        class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        Pass the check, and the lesson is done. The next
                        concept is one tap away.
                    </p>
                </li>
            </ol>
            <div class="mt-10 flex items-center gap-3">
                <span
                    aria-hidden="true"
                    class="text-emerald-800 dark:text-emerald-300"
                >
                    ←
                </span>
                <span
                    aria-hidden="true"
                    class="h-px flex-1 bg-neutral-300 dark:bg-pine-700"
                ></span>
                <p class="text-sm text-neutral-600 dark:text-neutral-400">
                    Then a new concept, and the same loop again.
                </p>
            </div>
        </div>
    </section>

    <section
        id="curriculum"
        aria-labelledby="tracks-heading"
        class="w-full bg-emerald-50/70 dark:bg-pine-900 scroll-mt-24 pt-12 sm:pt-16"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <Reveal class="max-w-[42rem]">
                <h2
                    id="tracks-heading"
                    class="text-3xl font-semibold tracking-tight sm:text-4xl"
                >
                    Pick a track
                </h2>
                <p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">
                    Start with one language. You can switch tracks at any time.
                    Progress saves per lesson in this browser.
                </p>
            </Reveal>
            <Reveal>
                <div
                    class="mt-6 border-b border-neutral-200 sm:mt-8 dark:border-pine-800"
                >
                    {#each data.tracks as track, i (track.id)}
                        <a
                            href={"/" + track.id}
                            class="grid grid-cols-[3.5rem_1fr_auto] items-baseline gap-x-4 border-t border-neutral-200 py-6 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none sm:grid-cols-[5rem_1fr_auto] sm:gap-x-8 sm:py-8 dark:border-pine-800 dark:hover:bg-pine-950 hover:bg-neutral-50"
                        >
                            <span
                                aria-hidden="true"
                                class="text-4xl leading-none font-semibold tracking-tight text-transparent tabular-nums select-none bg-gradient-to-br from-emerald-400 to-teal-600 bg-clip-text sm:text-6xl dark:from-emerald-500 dark:to-teal-700"
                            >
                                0{i + 1}
                            </span>
                            <span>
                                <h3 class="text-xl font-semibold sm:text-2xl">
                                    {track.title}
                                </h3>
                                <span
                                    class="mt-1 block text-sm text-neutral-500 dark:text-neutral-400"
                                >
                                    {track.modules.length} modules · {track.languageVersion}
                                    · {trackLessonCount(track.id)} lessons{#if mounted}
                                        · <span
                                            class="font-medium text-emerald-800 dark:text-emerald-300"
                                            >{trackFinishedCount(track.id)} finished</span
                                        >{/if}
                                </span>
                                {#if mounted}
                                    {@const trackNext = nextByTrack.get(track.id)}
                                    {@const trackFinished = trackFinishedCount(track.id)}
                                    {@const trackTotal = trackLessonCount(track.id)}
                                    {#if trackNext}
                                        <span class="mt-1 block text-sm font-medium text-emerald-800 dark:text-emerald-300">{trackFinished === 0 ? `Start with ${trackNext.title}` : `Next: ${trackNext.title}`}</span>
                                    {:else if trackTotal > 0 && trackFinished === trackTotal}
                                        <span class="mt-1 block text-sm font-medium text-emerald-800 dark:text-emerald-300">All finished</span>
                                    {/if}
                                {/if}
                            </span>
                            <span aria-hidden="true" class="self-center text-2xl text-neutral-400 dark:text-neutral-500">›</span>
                        </a>
                    {/each}
                </div>
            </Reveal>

            {#if mounted && continueLesson && (finishedKeys.size > 0 || answerRecords.length > 0)}
                <a
                    href={lessonHref(
                        continueLesson.trackId,
                        continueLesson.lessonId,
                    )}
                    class="mt-10 block border-t border-b border-neutral-200 py-6 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:bg-pine-950 hover:bg-neutral-50"
                >
                    <span
                        class="text-xs font-semibold tracking-widest text-emerald-800 uppercase dark:text-emerald-300"
                    >
                        Continue
                    </span>
                    <h3 class="mt-1 text-xl font-semibold">
                        {continueLesson.title}
                    </h3>
                    <span
                        class="mt-1 block text-sm text-neutral-600 dark:text-neutral-400"
                    >
                        {trackOf(continueLesson.trackId)} · {conceptTitle(
                            continueLesson.trackId,
                            continueLesson.conceptId,
                        )} · about {continueLesson.minutes} minutes
                    </span>
                </a>
            {/if}

            <section aria-label="Search lessons" class="mt-8 sm:mt-10">
                <h3 class="text-xl font-semibold">Search lessons</h3>
                <input
                    type="search"
                    value={searchQuery}
                    onfocus={() => void loadSearchIndex()}
                    oninput={(e) => {
                        void loadSearchIndex();
                        searchQuery = (e.currentTarget as HTMLInputElement).value;
                        activeResult = 0;
                        try {
                            sessionStorage.setItem("stepwise:landing-search", searchQuery);
                        } catch {
                            // Storage unavailable: search simply does not persist.
                        }
                    }}
                    onkeydown={handleSearchKeydown}
                    placeholder="Search by title, concept, or a word from a lesson…"
                    aria-label="Search lessons and concepts"
                    class="mt-3 min-h-11 w-full max-w-[32rem] rounded-lg border border-neutral-300 bg-white px-3 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900 dark:text-neutral-100"
                />
                {#if !searchQuery.trim() || (!searchLoading && !searchError)}
                    <p
                        class="mt-2 text-sm text-neutral-500 dark:text-neutral-400"
                        aria-live="polite"
                    >
                        {#if !searchQuery.trim()}
                            {totalLessons} lessons. Type to narrow.
                        {:else if searchMatches.length > searchResults.length}
                            {searchMatches.length} of {totalLessons} lessons {searchMatches.length === 1 ? 'matches' : 'match'},
                            showing first {searchResults.length}.
                        {:else}
                            {searchMatches.length} of {totalLessons} lessons {searchMatches.length === 1 ? 'matches' : 'match'}.
                        {/if}
                    </p>
                {/if}
                <p class="sr-only" aria-live="polite">
                    {searchQuery.trim() && searchResults.length > 0
                        ? activeResult +
                          1 +
                          " of " +
                          searchResults.length +
                          ": " +
                          searchResults[activeResult].title
                        : ""}
                </p>
                {#if searchError}
                    <p
                        role="alert"
                        class="mt-2 text-sm text-neutral-600 dark:text-neutral-400"
                    >
                        {searchError}
                    </p>
                {:else if searchQuery.trim()}
                    {#if searchLoading}
                        <p
                            class="mt-3 text-sm text-neutral-600 dark:text-neutral-400"
                            aria-live="polite"
                        >
                            Searching…
                        </p>
                    {:else if searchResults.length > 0}
                        <ul
                            aria-label="Search results"
                            class="mt-3 w-full max-w-[32rem] border-b border-neutral-200 dark:border-pine-800"
                        >
                            {#each searchResults as result, i (result.lessonKey)}
                                <li>
                                    <a
                                        href={lessonHref(
                                            result.trackId,
                                            result.lessonId,
                                        )}
                                        aria-current={i === activeResult
                                            ? "true"
                                            : undefined}
                                        class="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 border-t border-neutral-200 py-3 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900 {i ===
                                        activeResult
                                            ? 'ring-2 ring-emerald-700'
                                            : ''}"
                                    >
                                        <span
                                            class="rounded-full bg-neutral-900 px-2 py-0.5 text-xs font-bold text-white dark:bg-neutral-100 dark:text-neutral-900"
                                        >
                                            {result.trackTitle}
                                        </span>
                                        <span class="font-medium">
                                            {result.title}
                                        </span>
                                        <span
                                            class="text-sm text-neutral-500 dark:text-neutral-400"
                                        >
                                            {result.conceptTitle}
                                        </span>
                                        <span
                                            class="w-full truncate text-xs text-neutral-500 dark:text-neutral-400"
                                        >
                                            {result.snippet}
                                        </span>
                                    </a>
                                </li>
                            {/each}
                        </ul>
                    {:else if searchIndex.length > 0}
                        <div
                            class="mt-3 border-t border-neutral-200 pt-4 dark:border-pine-800"
                        >
                            <p class="text-sm">
                                No results for “{searchQuery.trim()}”.
                            </p>
                            <p
                                class="mt-2 text-sm text-neutral-600 dark:text-neutral-400"
                            >
                                Try a track page:
                                {#each data.tracks as track, i (track.id)}{i > 0
                                        ? " · "
                                        : " "}<a
                                        href={"/" + track.id}
                                        class="text-emerald-700 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-400"
                                    >
                                        {track.title}
                                    </a>{/each}
                            </p>
                        </div>
                    {/if}
                {:else if mounted}
                    <div class="mt-3">
                        {#if recentFinished.length > 0}
                            <p
                                class="text-sm font-medium text-neutral-700 dark:text-neutral-300"
                            >
                                Recently finished
                            </p>
                            {#if motionReduced}
                                <ul class="mt-2 flex flex-col gap-1">
                                    {#each recentFinished as lesson (lesson.trackId + "/" + lesson.lessonId)}
                                        <li>
                                            <a
                                                href={lessonHref(
                                                    lesson.trackId,
                                                    lesson.lessonId,
                                                )}
                                                class="inline-flex min-h-11 items-center text-sm text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                                            >
                                                {lesson.title}
                                                <span
                                                    class="text-neutral-500 dark:text-neutral-400"
                                                >
                                                    ({trackOf(lesson.trackId)})
                                                </span>
                                            </a>
                                        </li>
                                    {/each}
                                </ul>
                            {:else}
                                <div role="list" class="mt-2">
                                    {#key animatedRecentFinished
                                        .map((item) => item.id)
                                        .join(",")}
                                        <AnimatedList
                                            items={animatedRecentFinished}
                                            delay={200}
                                            class="items-stretch gap-1"
                                        >
                                            {#snippet children(item)}
                                                <span role="listitem" class="block">
                                                    <a
                                            href={lessonHref(
                                                item.trackId,
                                                item.lessonId,
                                            )}
                                            class="inline-flex min-h-11 items-center text-sm text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                                        >
                                            {item.title}
                                            <span
                                                class="text-neutral-500 dark:text-neutral-400"
                                            >
                                                ({trackOf(item.trackId)})
                                            </span>
                                        </a>
                                                </span>
                                            {/snippet}
                                        </AnimatedList>
                                    {/key}
                                </div>
                            {/if}
                        {:else}
                            <p
                                class="text-sm text-neutral-500 dark:text-neutral-400"
                            >
                                Finished lessons will appear here once you complete
                                one.
                            </p>
                        {/if}
                    </div>
                {/if}
            </section>
        </div>
    </section>

    <section
        id="install"
        aria-labelledby="install-heading"
        class="w-full scroll-mt-24 pt-12 sm:pt-16"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <Reveal class="max-w-[42rem]">
                <h2
                    id="install-heading"
                    class="text-3xl font-semibold tracking-tight sm:text-4xl"
                >
                    <ScrambleIn text="Run code on your machine" />
                </h2>
                <p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">
                    Code runs on your machine, not ours. A deployed copy
                    needs the companion.
                </p>
            </Reveal>
            <div class="mt-6 max-w-3xl sm:mt-8">
                <Reveal>
                    <h3 class="text-xl font-semibold sm:text-2xl">
                        The companion
                    </h3>
                    <div class="mt-4 flex flex-wrap items-center gap-2">
                        <code
                            class="min-w-0 flex-1 break-all rounded-lg bg-paper px-3 py-2 font-mono text-xs leading-relaxed text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"
                        >
                            curl -fsSL
                            https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.sh
                            | sh
                        </code><button
                            type="button"
                            aria-label="Copy macOS and Linux install command"
                            onclick={() =>
                                void copyInstallCommand(
                                    "unix",
                                    "curl -fsSL https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.sh | sh",
                                )}
                            class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800"
                        >
                            {installCopiedId === "unix" ? "Copied" : "Copy"}
                        </button>
                    </div>
                    <div class="mt-2 flex flex-wrap items-center gap-2">
                        <code
                            class="min-w-0 flex-1 break-all rounded-lg bg-paper px-3 py-2 font-mono text-xs leading-relaxed text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"
                        >
                            irm
                            https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.ps1
                            | iex
                        </code><button
                            type="button"
                            aria-label="Copy Windows install command"
                            onclick={() =>
                                void copyInstallCommand(
                                    "windows",
                                    "irm https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.ps1 | iex",
                                )}
                            class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800"
                        >
                            {installCopiedId === "windows" ? "Copied" : "Copy"}
                        </button>
                    </div>
                    <span aria-live="polite" class="sr-only">
                        {installCopiedId ? "Install command copied." : ""}
                    </span>{#if installCopyFailed}<p
                            role="alert"
                            class="mt-2 text-sm text-red-700 dark:text-red-300"
                        >
                            Copy failed. Copy the command manually.
                        </p>{/if}
                    <p
                        class="mt-4 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        Paste the token and port (default 18923) into
                        Companion on a Run step, then save and check.
                    </p>
                    <p class="mt-6">
                        <a
                            href="/guide"
                            class="inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-5 py-2 font-medium hover:border-emerald-600 transition-transform duration-150 ease-out motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500"
                        >
                            Full setup guide
                        </a>
                    </p>
                </Reveal>
            </div>
            <p
                class="mt-8 max-w-3xl text-sm text-neutral-600 dark:text-neutral-400"
            >
                Need a language tool? See <a
                    href="/guide#toolchains"
                    class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                >
                    Toolchains
                </a>.
            </p>
        </div>
    </section>

    <section
        id="settings"
        aria-label="Settings"
        class="w-full bg-emerald-50/70 dark:bg-pine-900 scroll-mt-24 pt-12 sm:pt-16 pb-12 sm:pb-16"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <h2 class="text-2xl font-semibold tracking-tight">Settings</h2>
            <SavingStatus />
            <p
                class="mt-1 max-w-[42rem] text-sm text-neutral-600 dark:text-neutral-400"
            >
                Theme follows your system setting. The toggle at the top of this
                page can force light or dark.
            </p>
            <p
                class="mt-1 max-w-[42rem] text-sm text-neutral-600 dark:text-neutral-400"
            >
                You can work through lessons by keyboard. Screen readers hear step
                results. The motion choice below applies.
            </p>
            <p
                class="mt-1 max-w-[42rem] text-sm text-neutral-600 dark:text-neutral-400"
            >
                Import a new curriculum pack on your <a
                    href="/dashboard#import-curriculum"
                    class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                >
                    dashboard
                </a>.
            </p>

            <div
                class="mt-6 border-t border-neutral-200 pt-8 sm:mt-8 dark:border-pine-800"
            >
                <h3 class="font-medium">Motion</h3>
                <div
                    role="group"
                    aria-label="Reduced motion"
                    class="mt-2 inline-flex rounded-lg border border-neutral-300 bg-white p-0.5 dark:border-pine-800 dark:bg-pine-800"
                >
                    {#each motionOptions as option (option.value)}
                        <button
                            type="button"
                            aria-pressed={reducedMotion === option.value}
                            onclick={() => applyMotion(option.value)}
                            class="inline-flex min-h-11 items-center rounded-md px-3 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none {reducedMotion ===
                            option.value
                                ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                                : 'hover:text-emerald-700'}"
                        >
                            {option.label}
                        </button>
                    {/each}
                </div>
                <p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    System uses your operating system setting. Reduce makes motion
                    almost instant. Full allows motion even if your system asks for
                    less.
                </p>
            </div>
        </div>
    </section>
</main>

<SiteFooter tracks={data.tracks} />

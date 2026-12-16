<script lang="ts">
    import { onMount } from "svelte";
    import DemoCard from "../lib/components/landing/DemoCard.svelte";
    import TextHighlighter from "../lib/components/landing/TextHighlighter.svelte";
    import ScrambleIn from "../lib/components/landing/ScrambleIn.svelte";
    import Reveal from "../lib/components/landing/Reveal.svelte";
    import NumberTicker from "../lib/components/landing/NumberTicker.svelte";
    import LanguageMarquee from "../lib/components/landing/LanguageMarquee.svelte";
    import { AnimatedList } from "../lib/components/magic/animated-list/index.js";
    import { WordRotate } from "../lib/components/magic/word-rotate/index.js";
    import { HeroVideoDialog } from "#lib/components/magic/hero-video-dialog/index.js";
    import { reducedMotion as effectiveReducedMotion } from "../lib/components/landing/reducedMotion.svelte.js";
    import { openStartPicker } from "../lib/components/landing/startPicker.svelte.js";
    import { Button } from "../lib/components/ui/button/index.js";
    import { Input } from "../lib/components/ui/input/index.js";
    import {
        activityByLesson,
        nextLessonInOrder,
        pickContinueLesson,
        recentFinishedLessons,
    } from "../lib/progress/logic";
    import {
        type AnswerRecord,
        type FinishedRecord,
    } from "../lib/progress/exportImport";
    import { loadProgress } from "../lib/progress/store";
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

    let searchQuery = $state("");
    let searchIndex = $state<SearchEntry[]>([]);
    let searchError = $state("");
    let searchLoading = $state(true);
    let searchStarted = $state(false);
    let activeResult = $state(0);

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
        [...recentFinished].reverse().map((lesson) => ({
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
    const pageSections = [
        { label: "Showcase", href: "#showcase" },
        { label: "Progress", href: "#progress" },
        { label: "Build with AI", href: "#build-ai" },
        { label: "Any language", href: "#any-language" },
        { label: "How it works", href: "#how" },
        { label: "Tracks", href: "#curriculum" },
        { label: "Install", href: "#install" },
    ];
    const totalModules = $derived(
        data.tracks.reduce((sum, t) => sum + t.modules.length, 0),
    );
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
        class="w-full relative overflow-clip pt-6 sm:pt-10 lg:pt-6 pb-8 sm:pb-12 bg-[radial-gradient(ellipse_65%_55%_at_78%_18%,rgba(167,243,208,0.40),transparent_70%)] dark:bg-[radial-gradient(ellipse_65%_55%_at_78%_18%,rgba(16,185,129,0.12),transparent_70%)]"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <div
                class="relative grid gap-x-8 gap-y-4 sm:gap-y-10 lg:grid-cols-2 lg:gap-x-12"
            >
                <Reveal class="relative lg:col-start-1 lg:self-start">
                    <p
                        class="hidden text-xs font-semibold tracking-widest text-emerald-800 uppercase sm:block dark:text-emerald-300"
                    >
                        {heroEyebrow}
                    </p>
                    <h1
                        id="hero-heading"
                        class="mt-0 text-4xl leading-[1.02] font-semibold tracking-tight text-balance sm:mt-3 sm:text-5xl"
                    >
                        We distilled coding from AI models into <TextHighlighter>
                            click-through lessons
                        </TextHighlighter>.
                    </h1>
                    <div
                        class="mt-4 max-w-2xl text-base leading-relaxed text-neutral-600 sm:mt-5 sm:text-lg dark:text-neutral-400"
                    >
                        <span class="block">
                            Learn by predicting what code does, in {#if motionReduced}{heroTrackWordsLabel}.{:else}<div
                                    data-word-rotate-track
                                    class="inline-flex align-baseline [&>div]:py-0"
                                >
                                    <WordRotate
                                        words={heroTrackWordsDotted}
                                        duration={2500}
                                        as="span"
                                        class="inline-block"
                                        motionProps={{
                                            initial: { opacity: 0, y: -14 },
                                            animate: { opacity: 1, y: 0 },
                                            exit: { opacity: 0, y: 14 },
                                            transition: {
                                                duration: 0.12,
                                                ease: "easeOut",
                                            },
                                        }}
                                    />
                                </div>{/if}
                        </span>
                        <span class="hidden sm:inline">
                            {totalLessons} lessons across {data.tracks.length} tracks
                            today:
                            {trackStatusLabel}. Stepwise can learn any language
                            next.
                            With the companion (a helper app on your computer)
                            or a local copy, your machine runs the code and it
                            never reaches us. A deployed copy without the
                            companion cannot run code steps.
                        </span>
                    </div>
                    <div class="mt-6 flex flex-wrap gap-3">
                        {#if mounted && continueLesson && (finishedKeys.size > 0 || answerRecords.length > 0)}
                            <a
                                href={lessonHref(
                                    continueLesson.trackId,
                                    continueLesson.lessonId,
                                )}
                                class="inline-flex min-h-11 items-center rounded-md bg-neutral-900 px-6 py-3 font-medium text-white shadow-sm transition-transform duration-150 ease-out hover:bg-neutral-800 motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
                            >
                                Continue: {continueLesson.title}
                            </a>
                            <Button variant="outline"
                                type="button"
                                onclick={() => openStartPicker()}
                                class="min-h-11 rounded-md border-neutral-300 px-6 py-3 font-medium hover:border-emerald-600 transition-transform duration-150 ease-out hover:bg-transparent hover:text-inherit motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500 dark:hover:bg-transparent dark:hover:text-inherit"
                            >
                                Pick a language
                            </Button>
                        {:else}
                            <Button variant="default"
                                type="button"
                                onclick={() => openStartPicker()}
                                class="inline-flex min-h-11 items-center rounded-md bg-neutral-900 px-6 py-3 font-medium text-white shadow-sm transition-transform duration-150 ease-out hover:bg-neutral-800 motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
                            >
                                Start learning
                            </Button>
                        {/if}
                        <a
                            href="#install"
                            class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-6 py-3 font-medium hover:border-emerald-600 transition-transform duration-150 ease-out motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500"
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
                            highlightedCode={data.demoHighlightedCode ??
                                undefined}
                        />
                    </div>
                </Reveal>
            </div>
            <dl
                class="relative mt-10 hidden grid-cols-2 gap-x-6 gap-y-3 border-t border-neutral-200 pt-5 sm:grid sm:grid-cols-4 dark:border-pine-800"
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

    <nav aria-label="On this page" class="w-full">
        <div class="mx-auto w-full max-w-6xl px-4">
            <ul
                class="flex gap-2 overflow-x-auto py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
                {#each pageSections as item (item.href)}
                    <li class="shrink-0">
                        <a
                            href={item.href}
                            class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 text-sm font-medium whitespace-nowrap hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500"
                        >
                            {item.label}
                        </a>
                    </li>
                {/each}
            </ul>
        </div>
    </nav>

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
                <p
                    class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400"
                >
                    Code runs on your machine in {totalLessons} lessons across
                    {data.tracks.length} tracks, and the AI explainer saves its conversation
                    in this browser with your own key.
                </p>
            </Reveal>
            <dl
                class="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-neutral-200 pt-4 text-sm sm:hidden dark:border-pine-800"
                aria-label="Stepwise in numbers"
            >
                <div class="flex items-baseline gap-x-1.5">
                    <dt class="text-neutral-500 dark:text-neutral-400">Lessons</dt>
                    <dd class="font-semibold tabular-nums text-neutral-600 dark:text-neutral-300"><NumberTicker value={totalLessons} /></dd>
                </div>
                <div class="flex items-baseline gap-x-1.5">
                    <dt class="text-neutral-500 dark:text-neutral-400">Modules</dt>
                    <dd class="font-semibold tabular-nums text-neutral-600 dark:text-neutral-300"><NumberTicker value={totalModules} /></dd>
                </div>
                <div class="flex items-baseline gap-x-1.5">
                    <dt class="text-neutral-500 dark:text-neutral-400">Languages</dt>
                    <dd class="font-semibold tabular-nums text-neutral-600 dark:text-neutral-300"><NumberTicker value={data.tracks.length} /></dd>
                </div>
                <div class="flex items-baseline gap-x-1.5">
                    <dt class="text-neutral-500 dark:text-neutral-400">Accounts</dt>
                    <dd class="font-semibold tabular-nums text-neutral-600 dark:text-neutral-300"><NumberTicker value={0} /></dd>
                </div>
            </dl>
            <figure class="mt-6 sm:mt-8">
                <HeroVideoDialog
                    videoSrc="/showcase/demo-lesson.webm"
                    thumbnailSrc="/showcase/crop-predict.png"
                    thumbnailAlt="Watch a full lesson being answered on a phone"
                    animationStyle="fade"
                    class="overflow-hidden rounded-3xl border border-neutral-200 shadow-sm dark:border-pine-800 [&>button]:block [&>button]:w-full [&_img]:block"
                />
                <p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">
                    One lesson from start to finish: predict, run, write code,
                    check. 58 seconds.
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
                    Any language
                </h2>
                <p
                    class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400"
                >
                    The next language comes as a pack you make.
                </p>
            </Reveal>
            <div
                class="mt-6 border-b border-neutral-200 sm:mt-8 dark:border-pine-800"
            >
                <Reveal>
                    <div
                        class="border-t border-neutral-200 py-5 dark:border-pine-800"
                    >
                        <h3 class="text-lg font-semibold sm:text-xl">
                            Built-in tracks
                        </h3>
                        <p
                            class="mt-1 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                        >
                            {trackStatusLabel}.
                        </p>
                    </div>
                </Reveal>
                <Reveal delay={80}>
                    <div
                        class="border-t border-neutral-200 py-5 dark:border-pine-800"
                    >
                        <h3 class="text-lg font-semibold sm:text-xl">
                            New languages arrive as packs
                        </h3>
                        <p
                            class="mt-1 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                        >
                            Make one with any AI. Use the prompt or <a
                                href="/build-curriculum-skill.md"
                                download
                                class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                            >
                                download the skill file
                            </a>, get one JSON file back, and paste it in the
                            <a
                                href="/dashboard#import-curriculum"
                                class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                            >
                                dashboard
                            </a>. Paste one lesson or module JSON the same way
                            to update or add it. A new lesson updates its module
                            file; a new module paste also updates track.json. On
                            a deployed copy, new packs appear after a rebuild.
                        </p>
                    </div>
                </Reveal>
                <Reveal delay={160}>
                    <div
                        class="border-t border-neutral-200 py-5 dark:border-pine-800"
                    >
                        <h3 class="text-lg font-semibold sm:text-xl">
                            Reading steps work first
                        </h3>
                        <p
                            class="mt-1 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                        >
                            Code steps need a runner profile for that toolchain.
                            Reading steps work until then. See the <a
                                href="/setup/build#import"
                                class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                            >
                                setup
                            </a>.
                        </p>
                    </div>
                </Reveal>
            </div>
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

                    <h3 class="text-lg font-semibold sm:text-xl">
                        See it work
                    </h3>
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

                    <h3 class="text-lg font-semibold sm:text-xl">
                        Predict what happens
                    </h3>
                    <p
                        class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        Pick what the code will print. The answer tells you why
                        at once.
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
                        Pass the check, and the lesson is done. The next concept
                        is one tap away.
                    </p>
                </li>
            </ol>
            <div class="mt-10 flex items-center gap-3">
                <span
                    aria-hidden="true"
                    class="h-px flex-1 bg-neutral-300 dark:bg-pine-700"
                ></span>
                <p class="text-sm text-neutral-600 dark:text-neutral-400">
                    Then a new concept, and the same loop again.
                </p>
            </div>
            <p class="mt-6">
                <a href="/lesson-types" class="inline-flex min-h-11 items-center rounded-md px-1 font-medium text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">See all 15 lesson types with live examples</a>
            </p>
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
                <p
                    class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400"
                >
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
                                        >
                                            {trackFinishedCount(track.id)} finished
                                        </span>{/if}
                                </span>
                                {#if mounted}
                                    {@const trackNext = nextByTrack.get(
                                        track.id,
                                    )}
                                    {@const trackFinished = trackFinishedCount(
                                        track.id,
                                    )}
                                    {@const trackTotal = trackLessonCount(
                                        track.id,
                                    )}
                                    {#if trackNext}
                                        <span
                                            class="mt-1 block text-sm font-medium text-emerald-800 dark:text-emerald-300"
                                        >
                                            {trackFinished === 0
                                                ? `Start with ${trackNext.title}`
                                                : `Next: ${trackNext.title}`}
                                        </span>
                                    {:else if trackTotal > 0 && trackFinished === trackTotal}
                                        <span
                                            class="mt-1 block text-sm font-medium text-emerald-800 dark:text-emerald-300"
                                        >
                                            All finished
                                        </span>
                                    {/if}
                                {/if}
                            </span>
                            <span
                                aria-hidden="true"
                                class="self-center text-2xl text-neutral-400 dark:text-neutral-500"
                            >
                                ›
                            </span>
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
                <Input
                    type="search"
                    value={searchQuery}
                    onfocus={() => void loadSearchIndex()}
                    oninput={(e) => {
                        void loadSearchIndex();
                        searchQuery = (e.currentTarget as HTMLInputElement)
                            .value;
                        activeResult = 0;
                        try {
                            sessionStorage.setItem(
                                "stepwise:landing-search",
                                searchQuery,
                            );
                        } catch {
                            // Storage unavailable: search simply does not persist.
                        }
                    }}
                    onkeydown={handleSearchKeydown}
                    placeholder="Search by title, concept, or a word from a lesson…"
                    aria-label="Search lessons and concepts"
                    class="mt-3 min-h-11 w-full max-w-[32rem] rounded-lg border-neutral-300 bg-white px-3 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900 dark:text-neutral-100"
                />
                {#if !searchQuery.trim() || (!searchLoading && !searchError)}
                    <p
                        class="mt-2 text-sm text-neutral-500 dark:text-neutral-400"
                        aria-live="polite"
                    >
                        {#if !searchQuery.trim()}
                            {totalLessons} lessons. Type to narrow.
                        {:else if searchMatches.length > searchResults.length}
                            {searchMatches.length} of {totalLessons} lessons {searchMatches.length ===
                            1
                                ? "matches"
                                : "match"}, showing first {searchResults.length}.
                        {:else}
                            {searchMatches.length} of {totalLessons} lessons {searchMatches.length ===
                            1
                                ? "matches"
                                : "match"}.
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
                                                <span
                                                    role="listitem"
                                                    class="block"
                                                >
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
                                                            ({trackOf(
                                                                item.trackId,
                                                            )})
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
                                Finished lessons will appear here once you
                                complete one.
                            </p>
                        {/if}
                    </div>
                {/if}
            </section>
        </div>
    </section>

    <section
        id="progress"
        aria-labelledby="progress-heading"
        class="w-full scroll-mt-24 pt-12 sm:pt-16"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <Reveal class="max-w-[42rem]">
                <h2
                    id="progress-heading"
                    class="text-3xl font-semibold tracking-tight sm:text-4xl"
                >
                    Your progress stays yours
                </h2>
                <p
                    class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400"
                >
                    Finished work stays in this browser and can move with you.
                </p>
            </Reveal>
            <Reveal>
                <div class="mt-6 grid gap-x-8 gap-y-6 sm:mt-8 md:grid-cols-3">
                    <div
                        class="border-t border-neutral-200 pt-4 dark:border-pine-800"
                    >
                        <h3 class="text-lg font-semibold">Review due</h3>
                        <p
                            class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400"
                        >
                            Lessons finished more than 7 days ago come back in
                            the
                            <a
                                href="/dashboard#review-heading"
                                class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                            >
                                dashboard review queue
                            </a>, starting with a predict or recall question.
                        </p>
                    </div>
                    <div
                        class="border-t border-neutral-200 pt-4 dark:border-pine-800"
                    >
                        <h3 class="text-lg font-semibold">
                            Test out and exams
                        </h3>
                        <p
                            class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400"
                        >
                            Skip ahead with a test-out probe, or take a timed
                            exam graded on your first try with a pass mark.
                        </p>
                    </div>
                    <div
                        class="border-t border-neutral-200 pt-4 dark:border-pine-800"
                    >
                        <h3 class="text-lg font-semibold">Export and import</h3>
                        <p
                            class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400"
                        >
                            Progress lives in this browser with no account; <a
                                href="/dashboard#your-data"
                                class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                            >
                                export it
                            </a> to one JSON file and import it on another device.
                        </p>
                    </div>
                </div>
            </Reveal>
        </div>
    </section>

    <section
        id="build-ai"
        aria-labelledby="build-ai-heading"
        class="w-full scroll-mt-24 pt-12 sm:pt-16"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <div class="grid gap-x-10 gap-y-8 lg:grid-cols-2">
                <Reveal class="max-w-[42rem]">
                    <h2
                        id="build-ai-heading"
                        class="text-3xl font-semibold tracking-tight sm:text-4xl"
                    >
                        Build a lesson with any AI
                    </h2>
                    <p
                        class="mt-2 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        Ask any AI for one lesson JSON, then paste it in the <a
                            href="/dashboard#import-curriculum"
                            class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                        >
                            dashboard paste box
                        </a>.
                    </p>
                    <p
                        class="mt-2 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        Auto places it in the module that teaches its concept,
                        or you can pick a module. A new lesson updates its
                        module file; a new module paste also updates track.json.
                    </p>
                </Reveal>
                <Reveal delay={80}>
                    <div
                        class="border-b border-neutral-200 dark:border-pine-800"
                    >
                        <div
                            class="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 py-4 dark:border-pine-800"
                        >
                            <span>
                                <span class="block font-medium">
                                    Build prompt
                                </span>
                                <span
                                    class="mt-1 block text-sm text-neutral-600 dark:text-neutral-400"
                                >
                                    For any AI chat.
                                </span>
                            </span>
                            <a
                                href="/prompts/build-stepwise-pack.md"
                                download
                                class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-5 py-2 font-medium hover:border-emerald-600 transition-transform duration-150 ease-out motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500"
                            >
                                Download prompt
                            </a>
                        </div>
                        <div
                            class="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 py-4 dark:border-pine-800"
                        >
                            <span>
                                <span class="block font-medium">
                                    Skill file
                                </span>
                                <span
                                    class="mt-1 block text-sm text-neutral-600 dark:text-neutral-400"
                                >
                                    For a coding agent.
                                </span>
                            </span>
                            <a
                                href="/build-curriculum-skill.md"
                                download
                                class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-5 py-2 font-medium hover:border-emerald-600 transition-transform duration-150 ease-out motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500"
                            >
                                Download skill file
                            </a>
                        </div>
                        <div
                            class="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 py-4 dark:border-pine-800"
                        >
                            <span>
                                <span class="block font-medium">Setup</span>
                                <span
                                    class="mt-1 block text-sm text-neutral-600 dark:text-neutral-400"
                                >
                                    Steps and checks for building with AI.
                                </span>
                            </span>
                            <a
                                href="/setup/build#build-with-ai"
                                class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-5 py-2 font-medium hover:border-emerald-600 transition-transform duration-150 ease-out motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500"
                            >
                                Build lessons with AI
                            </a>
                        </div>
                    </div>
                </Reveal>
            </div>
        </div>
    </section>

    <section
        id="install"
        aria-labelledby="install-heading"
        class="w-full scroll-mt-24 py-12 sm:py-16"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <Reveal class="max-w-[42rem]">
                <h2
                    id="install-heading"
                    class="text-3xl font-semibold tracking-tight sm:text-4xl"
                >
                    Run code on your machine
                </h2>
                <p
                    class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400"
                >
                    The companion runs lesson code on your computer. One command
                    installs it. Toolchains are separate.
                </p>
                <p
                    class="mt-2 max-w-2xl text-neutral-600 sm:hidden dark:text-neutral-400"
                >
                    With the companion (a helper app on your computer) or a
                    local copy, your machine runs the code and it never reaches
                    us. A deployed copy without the companion cannot run code
                    steps.
                </p>
            </Reveal>
            <div class="mt-6 flex flex-wrap gap-3">
                <a
                    href="/setup/run"
                    class="inline-flex min-h-11 items-center rounded-md bg-neutral-900 px-6 py-3 font-medium text-white shadow-sm transition-transform duration-150 ease-out hover:bg-neutral-800 motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
                >
                    Setup page
                </a>
                <a
                    href="/setup/run#toolchains"
                    class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-6 py-3 font-medium hover:border-emerald-600 transition-transform duration-150 ease-out motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500"
                >
                    Language toolchains
                </a>
            </div>
        </div>
    </section>
</main>

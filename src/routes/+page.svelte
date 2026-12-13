<script lang="ts">
    import { onMount } from "svelte";
    import DemoCard from "../lib/components/landing/DemoCard.svelte";
    import SiteFooter from "../lib/components/landing/SiteFooter.svelte";
    import PixelArt from "../lib/components/landing/PixelArt.svelte";
    import TextHighlighter from "../lib/components/landing/TextHighlighter.svelte";
    import ScrambleIn from "../lib/components/landing/ScrambleIn.svelte";
    import Reveal from "../lib/components/landing/Reveal.svelte";
    import NumberTicker from "../lib/components/landing/NumberTicker.svelte";
    import CurriculumChart from "../lib/components/landing/CurriculumChart.svelte";
    import ModuleChart from "../lib/components/landing/ModuleChart.svelte";
    import StepMixChart from "../lib/components/landing/StepMixChart.svelte";
    import {
        activityByLesson,
        pickContinueLesson,
        recentFinishedLessons,
    } from "../lib/progress/logic";
    import {
        parseProgress,
        progressCounts,
        serializeProgress,
        type AnswerRecord,
        type FinishedRecord,
        type ProgressExport,
        type ReducedMotion,
    } from "../lib/progress/exportImport";
    import {
        clearProgress,
        loadProgress,
        putReducedMotion,
        replaceProgress,
    } from "../lib/progress/store";
    import RunnerStatus from "../lib/components/RunnerStatus.svelte";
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
    let activeResult = $state(0);

    let importPending = $state<ProgressExport | null>(null);
    let importError = $state("");
    let importMessage = $state("");
    let resetConfirm = $state(false);
    let installCopiedId = $state("");
    let installCopyFailed = $state(false);

    const finishedKeys = $derived(new Set(finishedRecords.map((f) => f.id)));
    const activity = $derived(activityByLesson(finishedRecords, answerRecords));
    const continueLesson = $derived(
        mounted
            ? pickContinueLesson(data.catalogLessons, finishedKeys, activity)
            : undefined,
    );
    const recentFinished = $derived(
        recentFinishedLessons(finishedRecords, data.catalogLessons, 5),
    );
    const searchResults = $derived.by(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return [];
        const terms = q.split(/\s+/);
        return searchIndex
            .filter((e) => {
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
            })
            .slice(0, 20);
    });

    const totalLessons = $derived(data.catalogLessons.length);
    const totalModules = $derived(
        data.tracks.reduce((sum, t) => sum + t.modules.length, 0),
    );
    const chartRows = $derived(
        data.tracks.map((t) => ({
            track: t.title,
            lessons: trackLessonCount(t.id),
            modules: t.modules.length,
        })),
    );
    // Lessons per module number, per track. catalogLessons moduleId plus the
    // ordered track.modules ids give counts without new load data.
    const moduleChartRows = $derived.by(() => {
        const maxModules = Math.max(
            0,
            ...data.tracks.map((t) => t.modules.length),
        );
        return Array.from({ length: maxModules }, (_, i) => ({
            module: String(i + 1),
            values: Object.fromEntries(
                data.tracks.map((t) => [
                    t.id,
                    data.catalogLessons.filter(
                        (l) => l.trackId === t.id && l.moduleId === t.modules[i],
                    ).length,
                ]),
            ) as Record<string, number>,
        }));
    });
    const moduleChartTakeaway = $derived(
        "Most modules hold 5 lessons. " +
            data.tracks
                .map(
                    (t) =>
                        t.title +
                        " has " +
                        t.modules.length +
                        (t.modules.length === 1 ? " module" : " modules"),
                )
                .join(", ") +
            ".",
    );
    const stepMixTakeaway = $derived.by(() => {
        const totalSteps = data.stepMix.reduce((sum, r) => sum + r.total, 0);
        const groups: Array<{ label: string; value: number }> = [
            { label: "Read", value: data.stepMix.reduce((s, r) => s + r.read, 0) },
            { label: "Predict", value: data.stepMix.reduce((s, r) => s + r.predict, 0) },
            { label: "Do", value: data.stepMix.reduce((s, r) => s + r.do, 0) },
            { label: "Check", value: data.stepMix.reduce((s, r) => s + r.check, 0) },
            { label: "Map it out", value: data.stepMix.reduce((s, r) => s + r.map, 0) },
            { label: "Finish", value: data.stepMix.reduce((s, r) => s + r.finish, 0) },
        ];
        const top = groups.reduce((a, b) => (b.value > a.value ? b : a));
        return (
            totalSteps +
            " steps in all: " +
            data.stepMix.map((r) => r.track + " " + r.total).join(", ") +
            ". " +
            top.label +
            " steps are the largest group overall, with " +
            top.value +
            "."
        );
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
        try {
            await refreshProgress();
        } catch {
            storageError =
                "Progress cannot be saved in this browser (IndexedDB unavailable). Lessons still work.";
        }
        mounted = true;
        try {
            const res = await fetch("/api/search-index");
            if (!res.ok) throw new Error("status " + res.status);
            searchIndex = (await res.json()) as SearchEntry[];
        } catch {
            searchError =
                "Search index could not load. Track pages below still list every lesson.";
        } finally {
            searchLoading = false;
        }
    });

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

    async function downloadExport(): Promise<void> {
        const progress = await loadProgress();
        const text = serializeProgress(progress);
        const blob = new Blob([text], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "stepwise-progress.json";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
    }

    async function handleImportFile(event: Event): Promise<void> {
        const input = event.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        importMessage = "";
        if (!file) return;
        const text = await file.text();
        input.value = "";
        try {
            importPending = parseProgress(text);
            importError = "";
        } catch (err) {
            importPending = null;
            importError = err instanceof Error ? err.message : String(err);
        }
    }

    async function confirmImport(): Promise<void> {
        if (!importPending) return;
        const counts = progressCounts(importPending);
        try {
            // importPending is $state: IndexedDB cannot clone reactive proxies,
            // so save a plain snapshot (svelte-idb put throws otherwise).
            await replaceProgress($state.snapshot(importPending));
        } catch (err) {
            importError = err instanceof Error ? err.message : String(err);
            return;
        }
        importPending = null;
        importMessage =
            counts.finished +
            " finished-lesson records, " +
            counts.answers +
            " answers imported from the file.";
        try {
            await refreshProgress();
        } catch {
            storageError =
                "Progress was written but could not be re-read in this browser.";
        }
    }

    async function confirmReset(): Promise<void> {
        await clearProgress();
        window.location.reload();
    }
</script>

<svelte:head>
    <title>Stepwise: learn any language by running code</title>
    <meta
        name="description"
        content="Complete Dart, Go, and Rust tracks today, plus a Python starter pack and generated packs for the next language. You predict what code does, then run it on your machine with the companion or a local copy; a deployed copy without the companion cannot run code steps. No accounts."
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
                        Dart · Go · Rust · any language
                    </p>
                    <h1
                        id="hero-heading"
                        class="mt-3 text-4xl leading-[1.02] font-semibold tracking-tight text-balance sm:text-5xl"
                    >
                        Learn Dart, Go, and Rust by clicking through <TextHighlighter>
                            working code
                        </TextHighlighter>.
                    </h1>
                    <p
                        class="mt-5 max-w-2xl text-lg leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        {totalLessons} lessons across {data.tracks.length} tracks today:
                        Dart, Go, and Rust complete, Python starter pack. Stepwise can
                        learn any language next. With the companion or a local copy, your
                        machine runs the code and it never reaches us. A deployed copy
                        without the companion cannot run code steps.
                    </p>
                    <div class="mt-6 flex flex-wrap gap-3">
                        {#if mounted && continueLesson && (finishedKeys.size > 0 || answerRecords.length > 0)}
                            <a
                                href={lessonHref(
                                    continueLesson.trackId,
                                    continueLesson.lessonId,
                                )}
                                class="inline-flex min-h-11 items-center rounded-full bg-neutral-900 px-6 py-3 font-medium text-white shadow-sm transition-transform duration-150 ease-out hover:bg-neutral-800 motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
                            >
                                Continue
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
                            Set up in your browser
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

    <section
        class="w-full bg-emerald-50/70 dark:bg-pine-900 pt-8 sm:pt-10 pb-8 sm:pb-10"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <Reveal>
                <div class="mx-auto max-w-3xl">
                    <PixelArt />
                </div>
            </Reveal>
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
                    Any language, not just these tracks
                </h2>
                <p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">
                    The next language comes as a pack you make. Here is how.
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
                                Stepwise ships Dart, Go, and Rust complete today.
                                Python is a starter pack, with its own runner
                                profile. A generated pack adds the next language as
                                its own track.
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
                                </a>. Any AI chat or coding agent can use it. It
                                asks a few questions first: language, scope, level,
                                and count. Each question comes with a
                                recommendation. Accept them all or change what you
                                like. Then it returns one pack file.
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
                                </a>. The companion writes it to your content folder
                                when you launch it from this same copy root. Reload
                                your local copy. The lessons appear.
                            </p>
                            <p
                                class="mt-2 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                            >
                                A deployed copy needs more. Whoever runs it must
                                rebuild and redeploy it before custom packs appear
                                there. Dashboard import checks the file shape only.
                                Run the checker in a local clone for proof that the
                                code compiles and passes its tests. Or import the
                                pack in a clone with <code
                                    class="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-sm dark:bg-pine-900"
                                >
                                    content:import
                                </code>.
                            </p>
                        </div>
                    </div>
                </Reveal>
            </div>
            <Reveal>
                <p
                    class="mt-6 max-w-3xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
                >
                    One limit stays. Code steps need a runner profile for that
                    toolchain. A maintainer adds it once in the app code. Until
                    then, the pack imports and its reading steps work. Code steps
                    wait. See the <a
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
        <div
            class="mx-auto w-full max-w-6xl px-4 grid gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16 xl:gap-20"
        >
            <div class="lg:sticky lg:top-28 lg:self-start">
                <Reveal>
                    <h2
                        id="how-heading"
                        class="text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl"
                    >
                        <ScrambleIn text="How a lesson works" />
                    </h2>
                    <p
                        class="mt-4 max-w-md leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        The usual shape is see, predict, then write. Most
                        lessons start with a predict step. Short steps. No long
                        pages to skim.
                    </p>
                </Reveal>
            </div>
            <div class="border-b border-neutral-200 dark:border-pine-800">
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
                                See it work
                            </h3>
                            <p
                                class="mt-3 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                            >
                                A short example runs first. The lines that
                                matter are highlighted. You see the output
                                before you read about it.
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
                                Predict what happens
                            </h3>
                            <p
                                class="mt-3 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                            >
                                Pick what the code will print. The answer tells
                                you why at once. Some steps are quick quizzes
                                instead. Others show a diagram. You step through
                                it stage by stage. The demo at the top works
                                this way.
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
                                Write it yourself
                            </h3>
                            <p
                                class="mt-3 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                            >
                                Fill in missing lines or write the code from
                                scratch. Real tests on your machine check it.
                                Wrong guesses cost nothing here.
                            </p>
                        </div>
                    </div>
                </Reveal>
            </div>
        </div>
    </section>

    <section
        id="curriculum"
        aria-labelledby="curriculum-heading"
        class="w-full scroll-mt-24 pt-12 sm:pt-16"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <Reveal class="max-w-[42rem]">
                <h2
                    id="curriculum-heading"
                    class="text-3xl font-semibold tracking-tight sm:text-4xl"
                >
                    <ScrambleIn text="What is in the plan" />
                </h2>
                <p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">
                    {totalLessons} lessons across {data.tracks.length} tracks. Go has
                    the most lessons. Its testing and tooling lessons spread across a
                    module of their own. The Go track ends with a project. Three lessons
                    build a URL shortener file by file. You edit several files as you
                    go. One Go lesson is a timed exam. The pass mark is 70 percent. Test-out
                    probes let you pass to skip a concept you already know. Finished lessons
                    return in a dashboard review queue after 7 days.
                </p>
            </Reveal>
            <Reveal class="mx-auto mt-8 max-w-3xl">
                <CurriculumChart rows={chartRows} />
            </Reveal>
            <Reveal class="mt-8">
                <div class="grid gap-6 lg:grid-cols-2">
                    <ModuleChart
                        rows={moduleChartRows}
                        tracks={data.tracks}
                        takeaway={moduleChartTakeaway}
                    />
                    <StepMixChart
                        rows={data.stepMix}
                        takeaway={stepMixTakeaway}
                    />
                </div>
            </Reveal>
        </div>
    </section>

    <section
        aria-labelledby="tracks-heading"
        class="w-full bg-emerald-50/70 dark:bg-pine-900 pt-12 sm:pt-16"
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
                            class="grid grid-cols-[3.5rem_1fr] items-baseline gap-x-4 border-t border-neutral-200 py-6 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none sm:grid-cols-[5rem_1fr] sm:gap-x-8 sm:py-8 dark:border-pine-800 dark:hover:bg-pine-950 hover:bg-neutral-50"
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
                                        · {trackFinishedCount(track.id)} finished{/if}
                                </span>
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
                <input
                    type="search"
                    value={searchQuery}
                    oninput={(e) => {
                        searchQuery = (e.currentTarget as HTMLInputElement).value;
                        activeResult = 0;
                    }}
                    onkeydown={handleSearchKeydown}
                    placeholder="Search by title, concept, or a word from a lesson…"
                    aria-label="Search lessons and concepts"
                    class="mt-3 min-h-11 w-full max-w-[32rem] rounded-lg border border-neutral-300 bg-white px-3 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900 dark:text-neutral-100"
                />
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
                            <ul class="mt-2 flex flex-col gap-1">
                                {#each recentFinished as lesson (lesson.trackId + "/" + lesson.lessonId)}
                                    <li>
                                        <a
                                            href={lessonHref(
                                                lesson.trackId,
                                                lesson.lessonId,
                                            )}
                                            class="inline-flex min-h-11 items-center text-sm text-emerald-800 hover:underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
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
                    With the companion or a local copy, your machine runs the code.
                    It never reaches us. A deployed copy without the companion
                    cannot run code steps. Install one toolchain to start. Each row
                    links to the official page. It also shows the command that
                    checks your install.
                </p>
            </Reveal>
            <div class="mt-6 max-w-3xl sm:mt-8">
                <Reveal>
                    <h3 class="text-xl font-semibold sm:text-2xl">
                        For a deployed copy: the companion
                    </h3>
                    <p
                        class="mt-3 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        A deployed copy cannot run code steps by itself. The
                        companion runs on your machine. It runs the code for that
                        copy.
                    </p>
                    <ol
                        class="mt-4 max-w-xl list-decimal space-y-3 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400"
                    >
                        <li>
                            Install it with <code class="font-mono break-all">
                                curl -fsSL
                                https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.sh
                                | sh
                            </code>
                            on macOS or Linux. Or run the downloaded
                            <code class="font-mono">stepwise-companion.mjs</code>
                            file with
                            <code class="font-mono">
                                bun stepwise-companion.mjs
                            </code>. In a repo clone, run
                            <code class="font-mono">bun run companion</code>. It
                            listens on this machine only.
                        </li>
                        <li>
                            Copy the pairing token and port it prints on the first
                            run. The default port is 18923.
                        </li>
                        <li>
                            Paste them into the Companion section on any Run or edit
                            step. Save. Check the connection.
                        </li>
                    </ol>
                    <div class="mt-4 flex flex-wrap items-center gap-2">
                        <code
                            class="min-w-0 flex-1 break-all rounded-lg bg-neutral-900 px-3 py-2 font-mono text-xs leading-relaxed text-neutral-100"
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
                            class="min-w-0 flex-1 break-all rounded-lg bg-neutral-900 px-3 py-2 font-mono text-xs leading-relaxed text-neutral-100"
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
                            Copy did not work in this browser. Select the command
                            and copy it manually.
                        </p>{/if}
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
            <div
                class="mt-12 border-b border-neutral-200 lg:mt-16 dark:border-pine-800"
            >
                <Reveal>
                    <h3 class="text-xl font-semibold">Toolchains</h3>
                    <p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
                        Install one. Then run its check command.
                    </p>
                </Reveal>
                <Reveal>
                    <div
                        class="grid gap-2 border-t border-neutral-200 py-6 sm:grid-cols-[8rem_1fr] sm:gap-x-8 dark:border-pine-800"
                    >
                        <h4 class="text-lg font-semibold">Dart</h4>
                        <div>
                            <p
                                class="text-sm text-neutral-600 dark:text-neutral-400"
                            >
                                Install: <a
                                    href="https://dart.dev/get-dart"
                                    target="_blank"
                                    rel="noreferrer"
                                    class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                                >
                                    dart.dev/get-dart
                                </a>
                            </p>
                            <p
                                class="mt-2 text-sm text-neutral-600 dark:text-neutral-400"
                            >
                                Check: <code
                                    class="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-sm dark:bg-pine-900"
                                >
                                    dart --version
                                </code>
                            </p>
                            <p
                                class="mt-1 text-sm text-neutral-500 dark:text-neutral-400"
                            >
                                It prints a Dart SDK version line.
                            </p>
                        </div>
                    </div>
                </Reveal>
                <Reveal delay={80}>
                    <div
                        class="grid gap-2 border-t border-neutral-200 py-6 sm:grid-cols-[8rem_1fr] sm:gap-x-8 dark:border-pine-800"
                    >
                        <h4 class="text-lg font-semibold">Go</h4>
                        <div>
                            <p
                                class="text-sm text-neutral-600 dark:text-neutral-400"
                            >
                                Install: <a
                                    href="https://go.dev/doc/install"
                                    target="_blank"
                                    rel="noreferrer"
                                    class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                                >
                                    go.dev/doc/install
                                </a>
                            </p>
                            <p
                                class="mt-2 text-sm text-neutral-600 dark:text-neutral-400"
                            >
                                Check: <code
                                    class="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-sm dark:bg-pine-900"
                                >
                                    go version
                                </code>
                            </p>
                            <p
                                class="mt-1 text-sm text-neutral-500 dark:text-neutral-400"
                            >
                                It prints a go version line with your system at the
                                end.
                            </p>
                        </div>
                    </div>
                </Reveal>
                <Reveal delay={160}>
                    <div
                        class="grid gap-2 border-t border-neutral-200 py-6 sm:grid-cols-[8rem_1fr] sm:gap-x-8 dark:border-pine-800"
                    >
                        <h4 class="text-lg font-semibold">Rust</h4>
                        <div>
                            <p
                                class="text-sm text-neutral-600 dark:text-neutral-400"
                            >
                                Install: <a
                                    href="https://www.rust-lang.org/tools/install"
                                    target="_blank"
                                    rel="noreferrer"
                                    class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                                >
                                    rust-lang.org/tools/install
                                </a>
                            </p>
                            <p
                                class="mt-2 text-sm text-neutral-600 dark:text-neutral-400"
                            >
                                Check: <code
                                    class="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-sm dark:bg-pine-900"
                                >
                                    cargo --version
                                </code>
                            </p>
                            <p
                                class="mt-1 text-sm text-neutral-500 dark:text-neutral-400"
                            >
                                It prints a cargo version line.
                            </p>
                        </div>
                    </div>
                </Reveal>
                <Reveal delay={240}>
                    <div
                        class="grid gap-2 border-t border-neutral-200 py-6 sm:grid-cols-[8rem_1fr] sm:gap-x-8 dark:border-pine-800"
                    >
                        <h4 class="text-lg font-semibold">Python</h4>
                        <div>
                            <p
                                class="text-sm text-neutral-600 dark:text-neutral-400"
                            >
                                Install: <a
                                    href="https://www.python.org/downloads/"
                                    target="_blank"
                                    rel="noreferrer"
                                    class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
                                >
                                    python.org/downloads
                                </a>
                            </p>
                            <p
                                class="mt-2 text-sm text-neutral-600 dark:text-neutral-400"
                            >
                                Check: <code
                                    class="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-sm dark:bg-pine-900"
                                >
                                    python3 --version
                                </code>
                            </p>
                            <p
                                class="mt-1 text-sm text-neutral-500 dark:text-neutral-400"
                            >
                                It prints your Python version, such as Python
                                3.12.x.
                            </p>
                        </div>
                    </div>
                </Reveal>
            </div>
        </div>
    </section>

    <section
        id="settings"
        aria-label="Settings"
        class="w-full bg-emerald-50/70 dark:bg-pine-900 scroll-mt-24 pt-12 sm:pt-16 pb-12 sm:pb-16"
    >
        <div class="mx-auto w-full max-w-6xl px-4">
            <h2 class="text-2xl font-semibold tracking-tight">Settings</h2>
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
                <h3 class="font-medium">Progress file</h3>
                <div class="mt-2 flex flex-wrap gap-2">
                    <button
                        type="button"
                        onclick={() => void downloadExport()}
                        class="inline-flex min-h-11 items-center rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900"
                    >
                        Export progress
                    </button>
                    <label
                        class="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-neutral-300 px-4 py-2 focus-within:ring-2 focus-within:ring-emerald-700 dark:border-pine-800"
                    >
                        Import progress
                        <input
                            type="file"
                            accept=".json,application/json"
                            class="sr-only"
                            onchange={(e) => void handleImportFile(e)}
                        />
                    </label>
                </div>
                {#if importError}
                    <p
                        class="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
                        role="alert"
                    >
                        {importError} Your current progress is untouched.
                    </p>
                {/if}
                {#if importMessage}
                    <p
                        class="mt-3 text-sm text-emerald-800 dark:text-emerald-300"
                        aria-live="polite"
                    >
                        {importMessage}
                    </p>
                {/if}
                <p class="sr-only" aria-live="polite">
                    {importPending
                        ? "Import ready: " +
                          progressCounts(importPending).finished +
                          " finished-lesson records, " +
                          progressCounts(importPending).answers +
                          " answers in the file. Confirm to replace current progress."
                        : ""}
                </p>
                {#if importPending}
                    {@const counts = progressCounts(importPending)}
                    <div
                        class="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950"
                    >
                        <p class="text-sm text-amber-950 dark:text-amber-100">
                            Import {counts.finished} finished-lesson records and {counts.answers}
                            answers from the file? This replaces your current progress.
                        </p>
                        <p class="mt-1 text-sm text-amber-950 dark:text-amber-100">
                            Import also resets your demo pick and lesson positions.
                            They are not part of the progress file.
                        </p>
                        <p class="mt-1 text-sm text-amber-950 dark:text-amber-100">
                            Your theme choice and companion token and port survive
                            import. The motion setting in the file replaces your
                            current motion setting, or it resets to the system
                            default when the file has none.
                        </p>
                        <div class="mt-2 flex flex-wrap gap-2">
                            <button
                                type="button"
                                onclick={() => void confirmImport()}
                                class="inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
                            >
                                Confirm import
                            </button>
                            <button
                                type="button"
                                onclick={() => (importPending = null)}
                                class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                {/if}
            </div>

            <div
                class="mt-10 border-t border-neutral-200 pt-8 dark:border-pine-800"
            >
                <h3 class="font-medium">Reset</h3>
                {#if resetConfirm}
                    <div
                        class="mt-2 rounded-lg border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950"
                    >
                        <p
                            class="text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
                        >
                            Delete all finished lessons, answers, and settings saved
                            in this browser, including your motion setting, demo
                            pick, and lesson positions?
                        </p>
                        <p
                            class="mt-1 text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
                        >
                            Your theme choice and companion token and port, saved
                            outside progress storage, survive reset.
                        </p>
                        <div class="mt-2 flex flex-wrap gap-2">
                            <button
                                type="button"
                                onclick={() => void confirmReset()}
                                class="inline-flex min-h-11 items-center rounded-lg bg-red-700 px-3 py-1.5 text-sm font-medium text-white focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none"
                            >
                                Yes, reset progress
                            </button>
                            <button
                                type="button"
                                onclick={() => (resetConfirm = false)}
                                class="inline-flex min-h-11 items-center rounded-lg border border-red-300 px-3 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:border-red-800"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                {:else}
                    <button
                        type="button"
                        onclick={() => (resetConfirm = true)}
                        class="mt-2 inline-flex min-h-11 items-center rounded-lg border border-red-700 px-4 py-2 text-red-800 focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:text-red-300"
                    >
                        Reset progress
                    </button>
                {/if}
            </div>

            <div
                class="mt-10 border-t border-neutral-200 pt-8 dark:border-pine-800"
            >
                <h3 class="font-medium">Runner status</h3>
                <div class="mt-3 max-w-xl">
                    <RunnerStatus />
                </div>
            </div>

            <div
                class="mt-10 border-t border-neutral-200 pt-8 dark:border-pine-800"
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

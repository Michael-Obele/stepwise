<script lang="ts">
	import { onMount } from 'svelte';
	import ThemeToggle from '../lib/components/ThemeToggle.svelte';
	import DemoCard from '../lib/components/landing/DemoCard.svelte';
	import Reveal from '../lib/components/landing/Reveal.svelte';
	import NumberTicker from '../lib/components/landing/NumberTicker.svelte';
	import CurriculumChart from '../lib/components/landing/CurriculumChart.svelte';
	import { activityByLesson, pickContinueLesson } from '../lib/progress/logic';
	import {
		parseProgress,
		progressCounts,
		serializeProgress,
		type AnswerRecord,
		type FinishedRecord,
		type ProgressExport,
		type ReducedMotion
	} from '../lib/progress/exportImport';
	import {
		clearProgress,
		loadProgress,
		putReducedMotion,
		replaceProgress
	} from '../lib/progress/store';
	import RunnerStatus from '../lib/components/RunnerStatus.svelte';
	import type { PageProps } from './$types';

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
	let storageError = $state('');
	let reducedMotion = $state<ReducedMotion>('system');
	const motionOptions: Array<{ value: ReducedMotion; label: string }> = [
		{ value: 'system', label: 'System' },
		{ value: 'reduce', label: 'Reduce' },
		{ value: 'full', label: 'Full' }
	];

	let searchQuery = $state('');
	let searchIndex = $state<SearchEntry[]>([]);
	let searchError = $state('');
	let activeResult = $state(0);

	let importPending = $state<ProgressExport | null>(null);
	let importError = $state('');
	let importMessage = $state('');
	let resetConfirm = $state(false);

	const finishedKeys = $derived(new Set(finishedRecords.map((f) => f.id)));
	const activity = $derived(activityByLesson(finishedRecords, answerRecords));
	const continueLesson = $derived(
		mounted ? pickContinueLesson(data.catalogLessons, finishedKeys, activity) : undefined
	);
	const recentFinished = $derived.by(() => {
		return [...finishedRecords]
			.sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt))
			.map((f) => data.catalogLessons.find((l) => l.trackId + '/' + l.lessonId === f.id))
			.filter((l) => l !== undefined)
			.slice(0, 5);
	});
	const searchResults = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return [];
		const terms = q.split(/\s+/);
		return searchIndex
			.filter((e) => {
				const haystack = [e.title, e.trackTitle, e.lessonKey, e.moduleTitle, e.moduleOutcome, e.conceptTitle, e.say]
					.join(' ')
					.toLowerCase();
				return terms.every((t) => haystack.includes(t));
			})
			.slice(0, 20);
	});

	const totalLessons = $derived(data.catalogLessons.length);
	const totalModules = $derived(data.tracks.reduce((sum, t) => sum + t.modules.length, 0));
	const chartRows = $derived(
		data.tracks.map((t) => ({ track: t.title, lessons: trackLessonCount(t.id), modules: t.modules.length }))
	);

	function conceptTitle(trackId: string, conceptId: string): string {
		return (
			data.catalogConcepts.find((c) => c.trackId === trackId && c.conceptId === conceptId)?.title ??
			conceptId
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
			(l) => l.trackId === trackId && finishedKeys.has(l.trackId + '/' + l.lessonId)
		).length;
	}
	function lessonHref(trackId: string, lessonId: string): string {
		return '/learn/' + trackId + '/' + lessonId;
	}

	async function refreshProgress(): Promise<void> {
		const progress = await loadProgress();
		finishedRecords = progress.finished;
		answerRecords = progress.answers;
		const motion = progress.settings.find((s) => s.id === 'reducedMotion')?.reducedMotion;
		if (motion) {
			reducedMotion = motion;
			document.documentElement.dataset.motion = motion;
		}
	}

	onMount(async () => {
		try {
			await refreshProgress();
		} catch {
			storageError = 'Progress cannot be saved in this browser (IndexedDB unavailable). Lessons still work.';
		}
		mounted = true;
		try {
			const res = await fetch('/api/search-index');
			if (!res.ok) throw new Error('status ' + res.status);
			searchIndex = (await res.json()) as SearchEntry[];
		} catch {
			searchError = 'Search index could not load. Track pages below still list every lesson.';
		}
	});

	function handleSearchKeydown(event: KeyboardEvent): void {
		if (event.key === 'ArrowDown' && searchResults.length > 0) {
			event.preventDefault();
			activeResult = Math.min(activeResult + 1, searchResults.length - 1);
		} else if (event.key === 'ArrowUp' && searchResults.length > 0) {
			event.preventDefault();
			activeResult = Math.max(activeResult - 1, 0);
		} else if (event.key === 'Enter') {
			const result = searchResults[activeResult];
			if (result) {
				event.preventDefault();
				window.location.href = lessonHref(result.trackId, result.lessonId);
			}
		}
	}

	function applyMotion(value: ReducedMotion): void {
		reducedMotion = value;
		document.documentElement.dataset.motion = value;
		void putReducedMotion(value).catch(() => {});
	}

	async function downloadExport(): Promise<void> {
		const progress = await loadProgress();
		const text = serializeProgress(progress);
		const blob = new Blob([text], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = 'stepwise-progress.json';
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		URL.revokeObjectURL(url);
	}

	async function handleImportFile(event: Event): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		importMessage = '';
		if (!file) return;
		const text = await file.text();
		input.value = '';
		try {
			importPending = parseProgress(text);
			importError = '';
		} catch (err) {
			importPending = null;
			importError = err instanceof Error ? err.message : String(err);
		}
	}

	async function confirmImport(): Promise<void> {
		if (!importPending) return;
		const counts = progressCounts(importPending);
		await replaceProgress(importPending);
		importPending = null;
		importMessage = counts.finished + ' finished lessons, ' + counts.answers + ' answers imported.';
		try {
			await refreshProgress();
		} catch {
			storageError = 'Progress was written but could not be re-read in this browser.';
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
		content="Complete Dart, Go, and Rust tracks today, plus generated packs for the next language. You predict what code does, then run it on your machine. No accounts."
	/>
</svelte:head>

<header class="sticky top-0 z-40 border-b border-neutral-200 bg-white/80 backdrop-blur dark:border-pine-800 dark:bg-pine-950/80">
	<div class="mx-auto flex w-full max-w-6xl items-center gap-2 px-4 py-2">
		<a href="/" class="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-2 text-base font-semibold focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none" aria-current="page">
			<span aria-hidden="true" class="inline-flex size-6 items-center justify-center rounded-md bg-emerald-700 text-xs font-bold text-white">S</span>
			Stepwise
		</a>
		<nav aria-label="Page sections" class="ml-2 flex gap-1 overflow-x-auto whitespace-nowrap">
			<a href="#how" class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100">How it works</a>
			<a href="#curriculum" class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100">Curriculum</a>
			<a href="#any-language" class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100">Any language</a>
			<a href="#install" class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100">Install</a>
			<a href="/guide" class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100">Guide</a>
			<a href="/dashboard" class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100">Dashboard</a>
		</nav>
		<div class="ml-auto flex shrink-0 items-center">
			<ThemeToggle />
		</div>
	</div>
</header>

<main class="mx-auto w-full max-w-6xl px-4">
	{#if storageError}
		<p class="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100" role="alert">
			{storageError}
		</p>
	{/if}

	<section aria-labelledby="hero-heading" class="relative overflow-hidden py-14 sm:py-20">
		<div aria-hidden="true" class="pointer-events-none absolute -top-24 right-0 size-72 rounded-full bg-emerald-200/50 blur-3xl dark:bg-emerald-900/30"></div>
		<Reveal>
			<div class="relative max-w-3xl">
				<p class="text-xs font-bold tracking-widest text-emerald-800 uppercase dark:text-emerald-300">Dart · Go · Rust · any language</p>
				<h1 id="hero-heading" class="mt-4 text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-6xl">
					Learn Dart, Go, and Rust by clicking through working code.
				</h1>
				<p class="mt-5 max-w-2xl text-lg leading-relaxed text-neutral-600 dark:text-neutral-400">
					{totalLessons} lessons in complete Dart, Go, and Rust tracks today. Stepwise can learn any language next. Your machine runs the code; we never see it.
				</p>
				<div class="mt-8 flex flex-wrap gap-3">
					<a href="/learn/go/01-hello" class="inline-flex min-h-11 items-center rounded-full bg-neutral-900 px-6 py-3 font-medium text-white shadow-sm hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200">
						Start lesson 1
					</a>
					<a href="/guide#install" class="inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-6 py-3 font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500">
						Set up in your browser
					</a>
				</div>
				<dl class="mt-12 grid max-w-2xl grid-cols-2 gap-6 sm:grid-cols-4" aria-label="Stepwise in numbers">
					<div>
						<dt class="order-2 mt-1 block text-sm text-neutral-500 dark:text-neutral-400">Lessons</dt>
						<dd class="text-3xl font-semibold tabular-nums"><NumberTicker value={totalLessons} /></dd>
					</div>
					<div>
						<dt class="mt-1 text-sm text-neutral-500 dark:text-neutral-400">Modules</dt>
						<dd class="text-3xl font-semibold tabular-nums"><NumberTicker value={totalModules} /></dd>
					</div>
					<div>
						<dt class="mt-1 text-sm text-neutral-500 dark:text-neutral-400">Languages</dt>
						<dd class="text-3xl font-semibold tabular-nums"><NumberTicker value={data.tracks.length} /></dd>
					</div>
					<div>
						<dt class="mt-1 text-sm text-neutral-500 dark:text-neutral-400">Accounts</dt>
						<dd class="text-3xl font-semibold tabular-nums"><NumberTicker value={0} /></dd>
					</div>
				</dl>
			</div>
		</Reveal>
		<Reveal delay={120} class="relative mt-12 max-w-3xl">
			<DemoCard />
		</Reveal>
	</section>

	<section id="any-language" aria-labelledby="any-language-heading" class="scroll-mt-24 border-t border-neutral-200 py-14 dark:border-pine-800">
		<Reveal>
			<p class="text-xs font-bold tracking-widest text-emerald-800 uppercase dark:text-emerald-300">Generated curriculum packs</p>
			<h2 id="any-language-heading" class="mt-4 text-2xl font-semibold sm:text-3xl">Any language, not just these three</h2>
			<p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">You do not have to stop at the three tracks that ship today.</p>
		</Reveal>
		<div class="mt-8 grid gap-4 md:grid-cols-3">
			<Reveal>
				<div class="h-full rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="h-full rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
						<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Step 1</p>
						<h3 class="mt-2 text-lg font-semibold">Pick a language</h3>
						<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Stepwise ships Dart, Go, and Rust complete today. A generated pack adds the next language as its own track, with its own route.</p>
					</div>
				</div>
			</Reveal>
			<Reveal delay={80}>
				<div class="h-full rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="h-full rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
						<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Step 2</p>
						<h3 class="mt-2 text-lg font-semibold">Hand an AI the skill</h3>
						<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Copy the prompt or <a href="/build-curriculum-skill.md" download class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">download the skill file</a> from the <a href="/guide#build-with-ai" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">guide</a>. Any AI, web chat or coding agent, can build lessons from it. It asks for language, scope, level, and count first.</p>
					</div>
				</div>
			</Reveal>
			<Reveal delay={160}>
				<div class="h-full rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="h-full rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
						<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Step 3</p>
						<h3 class="mt-2 text-lg font-semibold">Import and learn</h3>
						<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Upload the pack on your <a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard</a>. The companion writes it to your content folder. Reload your local copy and the lessons appear.</p>
					</div>
				</div>
			</Reveal>
		</div>
		<Reveal>
			<p class="mt-6 max-w-3xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Code steps need a runner profile for that toolchain, added once in the app; until then the pack imports and its reading steps work. See the <a href="/guide#import" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">guide</a>.</p>
		</Reveal>
	</section>

	<section id="how" aria-labelledby="how-heading" class="scroll-mt-24 border-t border-neutral-200 py-14 dark:border-pine-800">
		<Reveal>
			<h2 id="how-heading" class="text-2xl font-semibold sm:text-3xl">How a lesson works</h2>
			<p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">Three moves, in this order, every time. Short steps. No long pages to skim.</p>
		</Reveal>
		<div class="mt-8 grid gap-4 md:grid-cols-3">
			<Reveal>
				<div class="h-full rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="h-full rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
						<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Step 1</p>
						<h3 class="mt-2 text-lg font-semibold">See it work</h3>
						<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">A short example runs first. The lines that matter are highlighted. You see the output before you read about it.</p>
					</div>
				</div>
			</Reveal>
			<Reveal delay={80}>
				<div class="h-full rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="h-full rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
						<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Step 2</p>
						<h3 class="mt-2 text-lg font-semibold">Predict what happens</h3>
						<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Pick what the code will print or do. The answer tells you why, right away. The demo at the top uses this same step.</p>
					</div>
				</div>
			</Reveal>
			<Reveal delay={160}>
				<div class="h-full rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="h-full rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
						<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Step 3</p>
						<h3 class="mt-2 text-lg font-semibold">Write it yourself</h3>
						<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Fill in missing lines or write the code from scratch. Real tests on your machine check it. Wrong guesses cost nothing here.</p>
					</div>
				</div>
			</Reveal>
		</div>
	</section>


	<section id="curriculum" aria-labelledby="curriculum-heading" class="scroll-mt-24 border-t border-neutral-200 py-14 dark:border-pine-800">
		<Reveal>
			<h2 id="curriculum-heading" class="text-2xl font-semibold sm:text-3xl">What is in the plan</h2>
			<p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">
				{totalLessons} lessons across {data.tracks.length} tracks. Go has the most lessons because it spreads testing and tooling across its own module.
			</p>
		</Reveal>
		<Reveal class="mx-auto mt-8 max-w-3xl">
			<CurriculumChart rows={chartRows} />
		</Reveal>
	</section>

	<section aria-labelledby="tracks-heading" class="border-t border-neutral-200 py-14 dark:border-pine-800">
		<Reveal>
			<h2 id="tracks-heading" class="text-2xl font-semibold sm:text-3xl">Pick a track</h2>
			<p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">Start with one language. You can switch tracks at any time. Progress saves per lesson in this browser.</p>
		</Reveal>
		<Reveal>
			<div class="mt-8 grid gap-4 sm:grid-cols-3">
				{#each data.tracks as track (track.id)}
					<a href={'/' + track.id} class="block rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm hover:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900">
						<span class="block h-full rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
							<h3 class="text-xl font-semibold">{track.title}</h3>
							<span class="mt-1 block text-sm text-neutral-500 dark:text-neutral-400">
								{track.modules.length} modules · {track.languageVersion} · {trackLessonCount(track.id)} lessons{#if mounted}
									· {trackFinishedCount(track.id)} finished{/if}
							</span>
						</span>
					</a>
				{/each}
			</div>
		</Reveal>

		{#if mounted && continueLesson}
			<a
				href={lessonHref(continueLesson.trackId, continueLesson.lessonId)}
				class="mt-10 block rounded-3xl border-2 border-emerald-700 bg-emerald-50 p-2 shadow-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-emerald-950"
			>
				<span class="block rounded-2xl p-4">
					<span class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Continue</span>
					<h3 class="mt-1 text-xl font-semibold">{continueLesson.title}</h3>
					<span class="mt-1 block text-sm text-neutral-600 dark:text-neutral-400">
						{trackOf(continueLesson.trackId)} · {conceptTitle(continueLesson.trackId, continueLesson.conceptId)} · about {continueLesson.minutes} minutes
					</span>
				</span>
			</a>
		{/if}

		<section aria-label="Search lessons" class="mt-10">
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
				class="mt-3 min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900 dark:text-neutral-100"
			/>
			{#if searchError}
				<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">{searchError}</p>
			{:else if searchQuery.trim()}
				{#if searchResults.length > 0}
					<ul aria-label="Search results" class="mt-3 flex flex-col gap-2">
						{#each searchResults as result, i (result.lessonKey)}
							<li>
								<a
									href={lessonHref(result.trackId, result.lessonId)}
									aria-current={i === activeResult ? 'true' : undefined}
									class="flex min-h-11 flex-wrap items-center gap-2 rounded-lg border border-neutral-200 bg-white p-3 hover:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900 {i ===
									activeResult
										? 'ring-2 ring-emerald-700'
										: ''}"
								>
									<span class="rounded-full bg-neutral-900 px-2 py-0.5 text-xs font-bold text-white dark:bg-neutral-100 dark:text-neutral-900">{result.trackTitle}</span>
									<span class="font-medium">{result.title}</span>
									<span class="text-sm text-neutral-500 dark:text-neutral-400">{result.conceptTitle}</span>
									<span class="w-full truncate text-xs text-neutral-500 dark:text-neutral-400">{result.snippet}</span>
								</a>
							</li>
						{/each}
					</ul>
				{:else if searchIndex.length > 0}
					<div class="mt-3 rounded-lg border border-neutral-200 bg-white p-4 dark:border-pine-800 dark:bg-pine-900">
						<p class="text-sm">No results for “{searchQuery.trim()}”.</p>
						<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
							Try a track page:
							{#each data.tracks as track, i (track.id)}{i > 0 ? ' · ' : ' '}<a href={'/' + track.id} class="text-emerald-700 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-400">{track.title}</a>{/each}
						</p>
					</div>
				{/if}
			{:else if mounted}
				<div class="mt-3">
					{#if recentFinished.length > 0}
						<p class="text-sm font-medium text-neutral-700 dark:text-neutral-300">Recently finished</p>
						<ul class="mt-2 flex flex-col gap-1">
							{#each recentFinished as lesson (lesson.trackId + '/' + lesson.lessonId)}
								<li>
									<a href={lessonHref(lesson.trackId, lesson.lessonId)} class="inline-flex min-h-11 items-center text-sm text-emerald-800 hover:underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">
										{lesson.title} <span class="text-neutral-500 dark:text-neutral-400">({trackOf(lesson.trackId)})</span>
									</a>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="text-sm text-neutral-500 dark:text-neutral-400">Finished lessons will appear here once you complete one.</p>
					{/if}
				</div>
			{/if}
		</section>
	</section>

	<section id="install" aria-labelledby="install-heading" class="scroll-mt-24 border-t border-neutral-200 py-14 dark:border-pine-800">
		<Reveal>
			<h2 id="install-heading" class="text-2xl font-semibold sm:text-3xl">Run code on your machine</h2>
			<p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">
				Code never runs on a lesson server. Install one toolchain to start. Each card links to the official install page and the check command for a terminal.
			</p>
		</Reveal>
		<div class="mt-8 grid gap-4 lg:grid-cols-3">
			<Reveal>
				<div class="h-full rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="h-full rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
						<h3 class="text-lg font-semibold">Dart</h3>
						<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
							Official install: <a href="https://dart.dev/get-dart" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dart.dev/get-dart</a>
						</p>
						<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>dart --version</code></pre>
						<p class="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Prints a Dart SDK version line.</p>
					</div>
				</div>
			</Reveal>
			<Reveal delay={80}>
				<div class="h-full rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="h-full rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
						<h3 class="text-lg font-semibold">Go</h3>
						<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
							Official install: <a href="https://go.dev/doc/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">go.dev/doc/install</a>
						</p>
						<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>go version</code></pre>
						<p class="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Prints a go version line with your system at the end.</p>
					</div>
				</div>
			</Reveal>
			<Reveal delay={160}>
				<div class="h-full rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="h-full rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
						<h3 class="text-lg font-semibold">Rust</h3>
						<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
							Official install: <a href="https://www.rust-lang.org/tools/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">rust-lang.org/tools/install</a>
						</p>
						<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>cargo --version</code></pre>
						<p class="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Prints a cargo version line.</p>
					</div>
				</div>
			</Reveal>
		</div>

		<Reveal>
			<div class="mt-4 rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
					<h3 class="text-lg font-semibold">For a deployed copy: the companion</h3>
					<ul class="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
						<li>Run <code class="font-mono">bun run companion</code> in the repo folder. It listens on this machine only.</li>
						<li>Copy the pairing token and port (default 18923) it prints on the first run.</li>
						<li>Paste them into the Companion section on any Run or edit step, save, and check the connection.</li>
					</ul>
					<p class="mt-4">
						<a href="/guide" class="inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-5 py-2 font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500">Full setup guide</a>
					</p>
				</div>
			</div>
		</Reveal>
	</section>

	<section id="settings" aria-label="Settings" class="scroll-mt-24 border-t border-neutral-200 py-14 dark:border-pine-800">
		<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
			<div class="rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
				<h2 class="text-xl font-semibold">Settings</h2>
				<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Theme (light or dark) is in the toggle at the top of this page.</p>
				<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Import a new curriculum pack on your <a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard</a>.</p>

				<h3 class="mt-6 font-medium">Progress file</h3>
				<div class="mt-2 flex flex-wrap gap-2">
					<button
						type="button"
						onclick={() => void downloadExport()}
						class="inline-flex min-h-11 items-center rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900"
					>Export progress</button>
					<label class="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-neutral-300 px-4 py-2 focus-within:ring-2 focus-within:ring-emerald-700 dark:border-pine-800">
						Import progress
						<input type="file" accept=".json,application/json" class="sr-only" onchange={(e) => void handleImportFile(e)} />
					</label>
				</div>
				{#if importError}
					<p class="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100" role="alert">{importError} Your current progress is untouched.</p>
				{/if}
				{#if importMessage}
					<p class="mt-3 text-sm text-emerald-800 dark:text-emerald-300" aria-live="polite">{importMessage}</p>
				{/if}
				{#if importPending}
					{@const counts = progressCounts(importPending)}
					<div class="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950">
						<p class="text-sm text-amber-950 dark:text-amber-100">
							Import {counts.finished} finished lessons, {counts.answers} answers? This replaces your current progress.
						</p>
						<div class="mt-2 flex flex-wrap gap-2">
							<button
								type="button"
								onclick={() => void confirmImport()}
								class="inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
							>Confirm import</button>
							<button
								type="button"
								onclick={() => (importPending = null)}
								class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800"
							>Cancel</button>
						</div>
					</div>
				{/if}

				<h3 class="mt-6 font-medium">Reset</h3>
				{#if resetConfirm}
					<div class="mt-2 rounded-lg border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950">
						<p class="text-sm text-red-900 dark:bg-red-950 dark:text-red-100">Delete all finished lessons, answers, and settings saved in this browser?</p>
						<div class="mt-2 flex flex-wrap gap-2">
							<button
								type="button"
								onclick={() => void confirmReset()}
								class="inline-flex min-h-11 items-center rounded-lg bg-red-700 px-3 py-1.5 text-sm font-medium text-white focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none"
							>Yes, reset progress</button>
							<button
								type="button"
								onclick={() => (resetConfirm = false)}
								class="inline-flex min-h-11 items-center rounded-lg border border-red-300 px-3 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:border-red-800"
							>Cancel</button>
						</div>
					</div>
				{:else}
					<button
						type="button"
						onclick={() => (resetConfirm = true)}
						class="mt-2 inline-flex min-h-11 items-center rounded-lg border border-red-700 px-4 py-2 text-red-800 focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:text-red-300"
					>Reset progress</button>
				{/if}

				<h3 class="mt-6 font-medium">Runner status</h3>
				<RunnerStatus />

				<h3 class="mt-6 font-medium">Motion</h3>
				<div role="group" aria-label="Reduced motion" class="mt-2 inline-flex rounded-lg border border-neutral-300 bg-white p-0.5 dark:border-pine-800 dark:bg-pine-800">
					{#each motionOptions as option (option.value)}
						<button
							type="button"
							aria-pressed={reducedMotion === option.value}
							onclick={() => applyMotion(option.value)}
							class="inline-flex min-h-11 items-center rounded-md px-3 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none {reducedMotion ===
							option.value
								? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
								: 'hover:text-emerald-700'}"
						>{option.label}</button>
					{/each}
				</div>
				<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">System follows your operating system setting. Reduce makes transitions near-instant. Full allows motion even when the system asks for less.</p>
			</div>
		</div>
	</section>
</main>

<footer class="border-t border-neutral-200 dark:border-pine-800">
	<div class="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-6 text-sm text-neutral-600 dark:text-neutral-400">
		<span class="font-semibold text-neutral-900 dark:text-neutral-100">Stepwise</span>
		<a href="/guide" class="inline-flex min-h-11 items-center rounded-lg px-2 text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Guide</a>
		<a href="https://github.com/Michael-Obele/stepwise" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center rounded-lg px-2 text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">GitHub repo</a>
		<span class="w-full text-xs text-neutral-500 dark:text-neutral-400 sm:w-auto sm:flex-1 sm:text-right">Progress stays in your browser. No accounts.</span>
	</div>
</footer>
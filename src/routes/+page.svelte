<script lang="ts">
	import { onMount } from 'svelte';
	import ThemeToggle from '../lib/components/ThemeToggle.svelte';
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
	import { runnerStatus } from '../lib/remote/index';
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

	const runner = runnerStatus();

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

<main class="mx-auto w-full max-w-3xl px-4 py-10">
	<div class="flex justify-end"><ThemeToggle /></div>
	<h1 class="mt-2 text-3xl font-semibold">Stepwise</h1>
	<p class="mt-2 text-neutral-600 dark:text-neutral-400">Learn Dart, Go, and Rust one click at a time.</p>

	{#if storageError}
		<p class="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100" role="alert">
			{storageError}
		</p>
	{/if}

	{#if mounted && continueLesson}
		<a
			href={lessonHref(continueLesson.trackId, continueLesson.lessonId)}
			class="mt-6 block rounded-xl border-2 border-emerald-700 bg-emerald-50 p-5 shadow-sm dark:bg-emerald-950"
		>
			<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Continue</p>
			<h2 class="mt-1 text-xl font-semibold">{continueLesson.title}</h2>
			<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
				{trackOf(continueLesson.trackId)} · {conceptTitle(continueLesson.trackId, continueLesson.conceptId)} · about {continueLesson.minutes} minutes
			</p>
		</a>
	{/if}

	<section aria-label="Search lessons" class="mt-8">
		<h2 class="text-xl font-semibold">Search lessons</h2>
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
			class="mt-3 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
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
								class="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3 hover:border-emerald-500 {i ===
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
				<div class="mt-3 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4">
					<p class="text-sm">No results for “{searchQuery.trim()}”.</p>
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
						Try a track page:
						{#each data.tracks as track, i}{i > 0 ? ' · ' : ' '}<a href={'/' + track.id} class="text-emerald-700 underline dark:text-emerald-400">{track.title}</a>{/each}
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
								<a href={lessonHref(lesson.trackId, lesson.lessonId)} class="text-sm text-emerald-800 hover:underline dark:text-emerald-300">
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

	<div class="mt-8 grid gap-4 sm:grid-cols-2">
		{#each data.tracks as track}
			<a href={'/' + track.id} class="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 shadow-sm hover:border-emerald-500">
				<h2 class="text-xl font-semibold">{track.title}</h2>
				<p class="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
					{track.modules.length} modules · {track.languageVersion} · {trackLessonCount(track.id)} lessons{#if mounted}
						· {trackFinishedCount(track.id)} finished{/if}
				</p>
			</a>
		{/each}
	</div>

	<section aria-label="Settings" class="mt-12 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 shadow-sm">
		<h2 class="text-xl font-semibold">Settings</h2>
		<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Theme (light or dark) is in the toggle at the top of this page.</p>

		<h3 class="mt-6 font-medium">Progress file</h3>
		<div class="mt-2 flex flex-wrap gap-2">
			<button
				type="button"
				onclick={() => void downloadExport()}
				class="rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
			>Export progress</button>
			<label class="cursor-pointer rounded-lg border border-neutral-300 dark:border-neutral-700 px-4 py-2 focus-within:ring-2 focus-within:ring-emerald-700">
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
				<div class="mt-2 flex gap-2">
					<button
						type="button"
						onclick={() => void confirmImport()}
						class="rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
					>Confirm import</button>
					<button
						type="button"
						onclick={() => (importPending = null)}
						class="rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
					>Cancel</button>
				</div>
			</div>
		{/if}

		<h3 class="mt-6 font-medium">Reset</h3>
		{#if resetConfirm}
			<div class="mt-2 rounded-lg border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950">
				<p class="text-sm text-red-900 dark:bg-red-950 dark:text-red-100">Delete all finished lessons, answers, and settings saved in this browser?</p>
				<div class="mt-2 flex gap-2">
					<button
						type="button"
						onclick={() => void confirmReset()}
						class="rounded-lg bg-red-700 px-3 py-1.5 text-sm font-medium text-white focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none"
					>Yes, reset progress</button>
					<button
						type="button"
						onclick={() => (resetConfirm = false)}
						class="rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
					>Cancel</button>
				</div>
			</div>
		{:else}
			<button
				type="button"
				onclick={() => (resetConfirm = true)}
				class="mt-2 rounded-lg border border-red-700 px-4 py-2 text-red-800 dark:text-red-300 focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none"
			>Reset progress</button>
		{/if}

		<h3 class="mt-6 font-medium">Runner status</h3>
		{#if runner.loading && !runner.current}
			<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Checking runners…</p>
		{:else if runner.error}
			<p class="mt-1 text-sm text-red-800 dark:text-red-300">Runner status unavailable: {runner.error.message}</p>
		{:else if runner.current}
			<ul class="mt-2 flex flex-col gap-2">
				{#each runner.current as status}
					<li class="flex flex-wrap items-center gap-2 text-sm">
						<span class="font-medium">{status.language}</span>
						{#if status.present}
							<span class="rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Ready</span>
							<span class="text-neutral-600 dark:text-neutral-400">{status.version ?? status.bin}</span>
						{:else}
							<span class="rounded-full bg-neutral-500 px-2 py-0.5 text-xs font-bold text-white">Not found</span>
							<a href={status.installUrl} target="_blank" rel="noreferrer" class="text-emerald-700 underline dark:text-emerald-400">Install {status.language}</a>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Checking runners…</p>
		{/if}
		<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">App server runner is used when the companion is not paired; missing tools above still let every non-code step finish.</p>

		<h3 class="mt-6 font-medium">Motion</h3>
		<div role="group" aria-label="Reduced motion" class="mt-2 inline-flex rounded-lg border border-neutral-300 bg-white p-0.5 dark:border-neutral-700 dark:bg-neutral-800">
			{#each motionOptions as option}
				<button
					type="button"
					aria-pressed={reducedMotion === option.value}
					onclick={() => applyMotion(option.value)}
					class="rounded-md px-3 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none {reducedMotion ===
					option.value
						? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
						: 'hover:text-emerald-700'}"
				>{option.label}</button>
			{/each}
		</div>
		<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">System follows your operating system setting. Reduce makes transitions near-instant. Full allows motion even when the system asks for less.</p>
	</section>
</main>


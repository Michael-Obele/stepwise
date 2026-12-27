<script lang="ts">
	import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import { onMount, tick } from "svelte";
	import { invalidateAll } from "$app/navigation";
	import RunnerStatus from "#lib/components/RunnerStatus.svelte";
	import SavingStatus from "#lib/components/SavingStatus.svelte";
	import * as Collapsible from "#lib/components/ui/collapsible/index.js";
	import * as Table from "#lib/components/ui/table/index.js";
	import { Button } from "#lib/components/ui/button/index.js";
	import { Input } from "#lib/components/ui/input/index.js";
	import { Textarea } from "#lib/components/ui/textarea/index.js";
	import { Label } from "#lib/components/ui/label/index.js";
	import CompanionPairing from "#lib/components/player/CompanionPairing.svelte";
	import {
		activityByLesson,
		pickContinueLesson,
		recentFinishedLessons,
		reviewDueLessons,
	} from "#lib/progress/logic";
	import {
		clearProgress,
		loadProgress,
		mergeProgressIntoDb,
		putReducedMotion,
		replaceProgress,
	} from "#lib/progress/store";
	import {
		downloadProgressExport,
		parseProgress,
		progressCounts,
		progressExportText,
	} from "#lib/progress/exportImport";
	import type {
		AnswerRecord,
		FinishedRecord,
		ProgressExport,
		ReducedMotion,
	} from "#lib/progress/exportImport";
	import {
		fetchCompanionDevices,
		formatDeviceLastSeen,
		getCompanionToken,
	} from "#lib/runner/clientRun";
	import type { CompanionDevice } from "#lib/runner/clientRun";
	import { syncProgressWithCompanion } from "#lib/runner/progressSync";
	import { syncContentWithCompanion } from "#lib/runner/contentSync";
	import {
		companionStatus,
		companionStatusDotClass,
		companionStatusPhrase,
		ensureCompanionStatusPolling,
		refreshCompanionStatus,
	} from "#lib/runner/companionStatus.svelte";
	import {
		clearAiConfig,
		loadAiConfig,
		loadAiKey,
		mergeLoadedAiField,
		saveAiConfig,
		saveAiKey,
		testConnection,
		validateBaseUrl,
	} from "#lib/ai/explain";
	import { toast } from "svelte-sonner";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	let mounted = $state(false);
	let tokenSaved = $state(false);
	let companionChecking = $state(false);
	let syncing = $state(false);
	let syncMessage = $state("");
	let devices = $state<CompanionDevice[]>([]);
	const DEVICES_SEEN_KEY = "stepwise-known-device-ids";
	let devicesTimer: ReturnType<typeof setInterval> | undefined;
	const currentOrigin = $derived(
		typeof window !== "undefined" ? window.location.origin : "",
	);
	let autoSyncRan = false;
	let setupOpen = $state(true);
	let openTracks = $state<Record<string, boolean>>({});
	const SETUP_HASHES = [
		"your-data",
		"companion-settings",
		"runner-heading",
		"ai-settings",
		"motion-heading",
	];
	let hashCancelled = false;
	let hashTimeouts: ReturnType<typeof setTimeout>[] = [];
	let hashRafs: number[] = [];
	function scheduleHashTimeout(fn: () => void, ms: number): void {
		hashTimeouts.push(setTimeout(fn, ms));
	}
	function scheduleHashRaf(fn: () => void): void {
		hashRafs.push(requestAnimationFrame(fn));
	}
	async function applyDashboardHash(): Promise<void> {
		const hash = window.location.hash.replace(/^#/, "");
		if (!hash) return;
		const isCurrent = () =>
			!hashCancelled && window.location.hash.replace(/^#/, "") === hash;
		if (SETUP_HASHES.includes(hash)) setupOpen = true;
		await tick();
		if (!isCurrent()) return;
		const scroll = () =>
			document
				.getElementById(hash)
				?.scrollIntoView({ block: "start", behavior: "instant" });
		let tries = 0;
		const tryScroll = () => {
			if (!isCurrent()) return;
			if (document.getElementById(hash)) {
				scroll();
				return;
			}
			tries += 1;
			if (tries < 15) scheduleHashTimeout(tryScroll, 100);
		};
		scheduleHashRaf(() => scheduleHashRaf(tryScroll));
		for (const delay of [350, 800]) {
			scheduleHashTimeout(() => {
				if (isCurrent()) scroll();
			}, delay);
		}
		if (document.fonts) {
			void document.fonts.ready.then(() => {
				if (isCurrent()) scroll();
			});
		}
	}
	// Re-read tracks, modules, and lessons on mount so newly imported content
	// appears in this list without a full page reload.
	onMount(() => {
		void invalidateAll().catch(() => {});
	});

	// Poll for newly pairing devices so a phone joining gets a "connected"
	// toast with a Sync now action; the first fetch only seeds the known set.
	onMount(() => {
		devicesTimer = setInterval(() => void refreshDevices(true), 30000);
		return () => {
			if (devicesTimer) clearInterval(devicesTimer);
		};
	});

	onMount(() => {
		hashCancelled = false;
		void applyDashboardHash();
		const onHash = () => void applyDashboardHash();
		window.addEventListener("hashchange", onHash);
		return () => {
			hashCancelled = true;
			window.removeEventListener("hashchange", onHash);
			for (const id of hashTimeouts) clearTimeout(id);
			for (const id of hashRafs) cancelAnimationFrame(id);
			hashTimeouts = [];
			hashRafs = [];
		};
	});

	// Retry check re-runs the same health and token check the status dot uses;
	// the toast tells the user it finished and what the result was.
	async function retryCompanionCheck() {
		if (companionChecking) return;
		companionChecking = true;
		const loadingId = toast.loading("Checking companion...");
		try {
			const status = await refreshCompanionStatus();
			toast.dismiss(loadingId);
			switch (status.kind) {
				case "ok":
					toast.success("Companion connected.");
					break;
				case "no-token":
					toast.error(
						"No companion token saved yet. Pair below first.",
					);
					break;
				case "unreachable":
					toast.error(
						"Companion not reachable. Is it running on this computer?",
					);
					break;
				case "origin-not-allowed":
					toast.error(
						"Companion refused this page origin. Add it in companion.json and restart.",
					);
					break;
				case "token-rejected":
					toast.error(
						"Companion rejected the saved token. Paste the token from its terminal again.",
					);
					break;
				case "outdated":
					toast.warning(
						"Companion is an older build. Reinstall it with the setup command.",
					);
					break;
				default:
					toast.message("Companion status is still unknown.");
			}
		} catch {
			toast.dismiss(loadingId);
			toast.error("Companion check failed. Try again.");
		} finally {
			companionChecking = false;
		}
	}
	// Device-to-device sync: progress merges with the companion while content
	// files are pulled into this browser; either failure leaves the other intact.
	// Auto-sync runs once per page load when the companion is connected and
	// stays quiet; the button reports through toasts.
	async function syncNow(options: { silent?: boolean } = {}): Promise<void> {
		if (syncing) return;
		const silent = options.silent === true;
		syncing = true;
		syncMessage = "";
		const loadingId = silent
			? undefined
			: toast.loading("Syncing progress and lessons...");
		let synced = false;
		try {
			const [result, contentResult] = await Promise.all([
				syncProgressWithCompanion().catch((err) => ({
					kind: "local-error" as const,
					ok: false as const,
					message: err instanceof Error ? err.message : String(err),
				})),
				syncContentWithCompanion().catch((err) => ({
					kind: "local-error" as const,
					ok: false as const,
					message: err instanceof Error ? err.message : String(err),
				})),
			]);
			const lines: string[] = [];
			if (result.kind === "ok") {
				synced = true;
				lines.push(
					"Progress synced: " +
						result.counts.finished +
						(result.counts.finished === 1
							? " finished lesson, "
							: " finished lessons, ") +
						result.counts.answers +
						(result.counts.answers === 1 ? " answer." : " answers.")
				);
			} else {
				lines.push("Progress: " + result.message);
			}
			if (contentResult.kind === "ok") {
				lines.push(
					"Content synced: " +
						contentResult.fetched +
						(contentResult.fetched === 1 ? " file" : " files") +
						" fetched, " +
						contentResult.total +
						(contentResult.total === 1 ? " file" : " files") +
						" cached." +
						(contentResult.skipped > 0
							? " " +
								contentResult.skipped +
								(contentResult.skipped === 1 ? " file" : " files") +
								" skipped (will retry)."
							: "")
				);
			} else {
				lines.push("Content: " + contentResult.message);
			}
			syncMessage = lines.join(" ");
			if (!silent) {
				if (result.kind === "ok" && contentResult.kind === "ok")
					toast.success(syncMessage);
				else toast.error(syncMessage);
			}
		} catch (err) {
			syncMessage =
				"Sync failed: " +
				(err instanceof Error ? err.message : String(err));
			if (!silent) toast.error(syncMessage);
		} finally {
			if (loadingId !== undefined) toast.dismiss(loadingId);
			syncing = false;
		}
		if (!synced) return;
		// The sync itself succeeded; a re-read failure is a page problem, not a
		// sync failure, so say so plainly instead of blaming the sync.
		try {
			await refreshProgressAfterImport();
		} catch {
			syncMessage =
				"Progress synced, but this page could not reload it. Refresh to see it.";
		}
	}

	// Refresh the companion device list for the Sync card. A null fetch keeps
	// the old list. New device ids announce only when the known set was
	// seeded by an earlier fetch; the first-ever fetch seeds silently.
	async function refreshDevices(announceNew: boolean): Promise<void> {
		const fetched = await fetchCompanionDevices(
			companionStatus.url ?? undefined,
		);
		if (fetched === null) return;
		let known: string[] = [];
		let seeded = false;
		try {
			const raw = localStorage.getItem(DEVICES_SEEN_KEY);
			seeded = raw !== null;
			if (raw !== null) {
				const parsed: unknown = JSON.parse(raw);
				if (Array.isArray(parsed))
					known = parsed.filter(
						(x): x is string => typeof x === "string",
					);
			}
		} catch {
			known = [];
		}
		const knownSet = new Set(known);
		if (announceNew && seeded) {
			for (const d of fetched) {
				if (knownSet.has(d.id)) continue;
				toast.success(d.label + " connected.", {
					action: {
						label: "Sync now",
						onClick: () => void syncNow(),
					},
				});
			}
		}
		try {
			localStorage.setItem(
				DEVICES_SEEN_KEY,
				JSON.stringify([
					...new Set([...known, ...fetched.map((d) => d.id)]),
				]),
			);
		} catch {
			// Storage unavailable: the list still updates for this page load.
		}
		devices = fetched;
	}

	let finishedRecords = $state<FinishedRecord[]>([]);
	let answerRecords = $state<AnswerRecord[]>([]);
	let storageError = $state("");
	// Progress file import/reset, moved from the landing Settings section.
	let progressImportPending = $state<ProgressExport | null>(null);
	let progressImportMode = $state<"merge" | "replace">("merge");
	let progressImportError = $state("");
	let progressResetConfirm = $state(false);
	let reducedMotion = $state<ReducedMotion>("system");
	const motionOptions: Array<{ value: ReducedMotion; label: string }> = [
		{ value: "system", label: "System" },
		{ value: "reduce", label: "Reduce" },
		{ value: "full", label: "Full" },
	];
	let aiBaseUrl = $state("https://api.openai.com/v1");
	let aiModel = $state("");
	let aiKey = $state("");
	let aiInstructions = $state("");
	let aiError = $state("");
	let aiTesting = $state(false);
	let aiKeyVisible = $state(false);
	// AI settings load synchronously in onMount (before any await) so typed
	// values are never overwritten; dirtied fields keep the user's typing.
	let aiLoaded = $state(false);
	let aiDirty = $state({
		baseUrl: false,
		model: false,
		key: false,
		instructions: false,
	});
	// After Clear, autosave stays suppressed until the next user edit so the
	// cleared defaults are not immediately written back to storage.
	let aiAutosaveSuppressed = $state(false);
	let aiAutosaveTimer: ReturnType<typeof setTimeout> | undefined;
	function markAiDirty(
		field: "baseUrl" | "model" | "key" | "instructions",
	): void {
		aiDirty[field] = true;
		aiAutosaveSuppressed = false;
	}

	const finishedKeys = $derived(new Set(finishedRecords.map((f) => f.id)));
	const activity = $derived(activityByLesson(finishedRecords, answerRecords));
	const continueLesson = $derived(
		mounted
			? pickContinueLesson(data.catalogLessons, finishedKeys, activity)
			: undefined,
	);
	// Spaced review queue: finished lessons older than 7 days, oldest first, max 10.
	// Deterministic: sorted by finishedAt, ties broken by lesson key. No randomness.
	const reviewDue = $derived(
		reviewDueLessons(finishedRecords, data.catalogLessons),
	);
	const recentFinished = $derived(
		recentFinishedLessons(finishedRecords, data.catalogLessons, 8),
	);

	function trackOf(trackId: string): string {
		return data.tracks.find((t) => t.id === trackId)?.title ?? trackId;
	}
	function conceptTitle(trackId: string, conceptId: string): string {
		return (
			data.catalogConcepts.find(
				(c) => c.trackId === trackId && c.conceptId === conceptId,
			)?.title ?? conceptId
		);
	}
	function trackLessons(trackId: string) {
		return data.catalogLessons.filter((l) => l.trackId === trackId);
	}
	function trackFinishedCount(trackId: string): number {
		return trackLessons(trackId).filter((l) =>
			finishedKeys.has(l.trackId + "/" + l.lessonId),
		).length;
	}
	function moduleFinishedCount(
		trackId: string,
		moduleId: string,
		lessonIds: string[],
	): number {
		return lessonIds.filter((id) => finishedKeys.has(trackId + "/" + id))
			.length;
	}
	function lessonHref(trackId: string, lessonId: string): string {
		return "/learn/" + trackId + "/" + lessonId;
	}
	function finishedDate(trackId: string, lessonId: string): string {
		const rec = finishedRecords.find(
			(f) => f.id === trackId + "/" + lessonId,
		);
		return rec ? rec.finishedAt.slice(0, 10) : "";
	}

	// Silent autosave: typing persists (debounced) without Save clicks or
	// toast/status churn. Raw values are stored as typed (base URL trimmed
	// only); validation/normalization still happen at Save/Test/Ask time.
	$effect(() => {
		const baseUrl = aiBaseUrl;
		const model = aiModel;
		const key = aiKey;
		const instructions = aiInstructions;
		if (!aiLoaded || aiAutosaveSuppressed) return;
		const timer = setTimeout(() => {
			saveAiConfig({
				baseUrl: baseUrl.trim(),
				model: model.trim(),
				instructions,
			});
			saveAiKey(key);
		}, 400);
		aiAutosaveTimer = timer;
		return () => clearTimeout(timer);
	});

	onMount(async () => {
		// Load saved AI settings FIRST, synchronously, before any await, so
		// nothing typed in the meantime is overwritten (per-field dirty guard).
		const savedAi = loadAiConfig();
		aiBaseUrl = mergeLoadedAiField(
			savedAi.baseUrl,
			aiBaseUrl,
			aiDirty.baseUrl,
		);
		aiModel = mergeLoadedAiField(
			savedAi.model || undefined,
			aiModel,
			aiDirty.model,
		);
		aiInstructions = mergeLoadedAiField(
			savedAi.instructions || undefined,
			aiInstructions,
			aiDirty.instructions,
		);
		aiKey = mergeLoadedAiField(
			loadAiKey() || undefined,
			aiKey,
			aiDirty.key,
		);
		aiLoaded = true;
		ensureCompanionStatusPolling();
		try {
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
				reducedMotion = "system";
				document.documentElement.dataset.motion = "system";
			}
		} catch {
			storageError =
				"Progress cannot be read in this browser (IndexedDB unavailable). Lessons still work.";
		}
		tokenSaved = !!getCompanionToken();
		mounted = true;
		// The setup section renders only now; retry a deep-link scroll the
		// first pass may have given up on before it existed.
		if (window.location.hash) void applyDashboardHash();
	});

	// One automatic sync per page load, only once the companion reports
	// connected. autoSyncRan is a plain flag (not $state), so later status
	// polls cannot retrigger it.
	$effect(() => {
		if (!mounted || autoSyncRan) return;
		if (companionStatus.kind !== "ok") return;
		if (!getCompanionToken()) return;
		autoSyncRan = true;
		void syncNow({ silent: true });
		void refreshDevices(false);
	});

	function saveAiSettings(): void {
		aiError = "";
		let normalized: string;
		try {
			normalized = validateBaseUrl(aiBaseUrl);
		} catch (err) {
			aiError =
				err instanceof Error
					? err.message
					: "Enter a full address like https://api.openai.com/v1";
			return;
		}
		aiBaseUrl = normalized;
		const configSaved = saveAiConfig({
			baseUrl: normalized,
			model: aiModel.trim(),
			instructions: aiInstructions,
		});
		const keySaved = saveAiKey(aiKey.trim());
		if (configSaved && keySaved) {
			toast.success("Saved in this browser only.");
		} else {
			aiError =
				"Could not save in this browser. Storage may be unavailable.";
			toast.error(
				"Could not save in this browser. Storage may be unavailable.",
			);
		}
	}

	async function testAiConnection(): Promise<void> {
		aiError = "";
		let normalized: string;
		try {
			normalized = validateBaseUrl(aiBaseUrl);
		} catch (err) {
			aiError =
				err instanceof Error
					? err.message
					: "Enter a full address like https://api.openai.com/v1";
			return;
		}
		aiTesting = true;
		const loadingId = toast.loading("Testing connection...");
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), 60000);
		try {
			await testConnection({
				config: {
					baseUrl: normalized,
					model: aiModel.trim(),
					instructions: aiInstructions,
				},
				key: aiKey.trim(),
				signal: controller.signal,
			});
			toast.dismiss(loadingId);
			toast.success("Connected. Your AI replied.");
		} catch (err) {
			if (err instanceof Error && err.name === "AbortError") {
				aiError =
					"The connection test timed out after 60 seconds. Try again.";
			} else {
				aiError =
					err instanceof Error
						? err.message
						: "Connection failed. Check the address, model, and key, then try again.";
			}
			toast.dismiss(loadingId);
			toast.error(aiError);
		} finally {
			clearTimeout(timer);
			aiTesting = false;
		}
	}

	function clearAiSettings(): void {
		if (aiAutosaveTimer) clearTimeout(aiAutosaveTimer);
		aiAutosaveSuppressed = true;
		const removed = clearAiConfig();
		aiBaseUrl = "https://api.openai.com/v1";
		aiModel = "";
		aiKey = "";
		aiInstructions = "";
		aiError = "";
		if (removed) {
			toast.success("Saved key and settings removed from this browser.");
		} else {
			aiError =
				"Could not remove the saved key and settings from this browser. Storage may be unavailable.";
			toast.error(
				"Could not remove the saved key and settings from this browser. Storage may be unavailable.",
			);
		}
	}

	function applyMotion(value: ReducedMotion): void {
		reducedMotion = value;
		document.documentElement.dataset.motion = value;
		void putReducedMotion(value).catch(() => {});
	}

	async function refreshProgressAfterImport(): Promise<void> {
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
			reducedMotion = "system";
			// Import without a motion setting (or none saved yet): fall back to
			// the system default in this session too, matching the import copy.
			document.documentElement.dataset.motion = "system";
		}
	}

	async function handleImportFile(event: Event): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		if (file.size > 2_000_000) {
			progressImportPending = null;
			progressImportError =
				"That file is too large to be a Stepwise progress export.";
			input.value = "";
			return;
		}
		const text = await file.text();
		input.value = "";
		try {
			progressImportPending = parseProgress(text);
			progressImportMode = "merge";
			progressImportError = "";
		} catch (err) {
			progressImportPending = null;
			progressImportError =
				err instanceof Error ? err.message : String(err);
		}
	}

	async function copyProgressJson(): Promise<void> {
		try {
			await navigator.clipboard.writeText(await progressExportText());
			toast.success("Progress JSON copied.");
		} catch (err) {
			toast.error(
				"Could not copy progress JSON: " +
					(err instanceof Error ? err.message : String(err)),
			);
		}
	}

	async function exportProgress(): Promise<void> {
		try {
			await downloadProgressExport();
			toast.success("Progress exported.");
		} catch (err) {
			toast.error(
				"Could not export progress: " +
					(err instanceof Error ? err.message : String(err)),
			);
		}
	}

	async function confirmImport(): Promise<void> {
		if (!progressImportPending) return;
		// progressImportPending is $state: IndexedDB cannot clone reactive
		// proxies, so save a plain snapshot (svelte-idb put throws otherwise).
		const payload = $state.snapshot(progressImportPending);
		progressImportError = "";
		let successMessage = "";
		try {
			if (progressImportMode === "merge") {
				const { counts } = await mergeProgressIntoDb(payload);
				successMessage =
					"Merged. " +
					counts.finished +
					" finished-lesson records and " +
					counts.answers +
					" answers are now saved.";
			} else {
				const counts = progressCounts(payload);
				await replaceProgress(payload);
				successMessage =
					counts.finished +
					" finished-lesson records, " +
					counts.answers +
					" answers imported from the file.";
			}
		} catch (err) {
			progressImportError =
				err instanceof Error ? err.message : String(err);
			toast.error(progressImportError);
			return;
		}
		toast.success(successMessage);
		progressImportPending = null;
		try {
			await refreshProgressAfterImport();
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
	<title>Your progress: Stepwise</title>
	<meta
		name="description"
		content="Your Stepwise progress in this browser. Continue a lesson, review past lessons, and manage local setup and data."
	/>
</svelte:head>

<main class="mx-auto w-full max-w-6xl px-4 py-10">
	<p
		class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300"
	>
		Your dashboard
	</p>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
		Your progress
	</h1>
	<p
		class="mt-3 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400"
	>
		Progress stays in this browser. Lesson code runs only on this machine.
	</p>
	<SavingStatus />

	<!-- Everything below depends on IndexedDB progress. Until it loads the
	     real page is deferred behind a same-shape skeleton, so nothing that is
	     already painted moves when the data arrives (320px CLS was 0.78). -->
	{#if mounted}
	{#if finishedRecords.length === 0 && answerRecords.length === 0}
		<section
			aria-labelledby="first-run-heading"
			class="mt-8 rounded-xl border border-neutral-200 bg-white p-5 dark:border-pine-800 dark:bg-pine-900"
		>
			<h2 id="first-run-heading" class="text-xl font-semibold">
				Start with one lesson
			</h2>
			<p
				class="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
			>
				Pick a language and read one. Nothing to install to read.
			</p>
			<div class="mt-4 flex flex-wrap gap-2">
				<a
					href="/#curriculum"
					class="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground hover:bg-primary/80 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
				>
					Pick a language
				</a>
			</div>
			<div class="mt-3 flex flex-wrap gap-2">
				<a
					href="/setup/run"
					class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 text-sm hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
				>
					Run code on your machine
				</a>
				<a
					href="/#build-ai"
					class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 text-sm hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
				>
					Build with AI
				</a>
				<a
					href="/setup"
					class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 text-sm hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
				>
					Setup page
				</a>
			</div>
		</section>
	{:else if continueLesson}
		<section aria-labelledby="continue-heading" class="mt-8">
			<h2 id="continue-heading" class="sr-only">Continue</h2>
			<a
				href={lessonHref(
					continueLesson.trackId,
					continueLesson.lessonId,
				)}
				class="flex min-h-11 items-center justify-between gap-4 rounded-xl border border-emerald-700/60 bg-emerald-50 px-4 py-3 shadow-sm hover:bg-emerald-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-emerald-950 dark:hover:bg-emerald-900"
			>
				<span class="min-w-0">
					<span
						class="block text-xs leading-none font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300"
					>
						Continue
					</span>
					<span class="mt-0.5 block text-lg leading-6 font-semibold">
						{continueLesson.title}
					</span>
					<span
						class="block text-sm leading-5 text-neutral-600 dark:text-neutral-400"
					>
						{trackOf(continueLesson.trackId)} · {conceptTitle(
							continueLesson.trackId,
							continueLesson.conceptId,
						)} · about {continueLesson.minutes} minutes
					</span>
				</span>
				<span
					aria-hidden="true"
					class="hidden shrink-0 items-center gap-1 text-sm font-medium text-emerald-800 sm:inline-flex dark:text-emerald-300"
				>
					Resume<ArrowRightIcon class="size-4 shrink-0" />
				</span>
			</a>
		</section>
	{/if}
	{#if storageError}
		<p
			class="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
			role="alert"
		>
			{storageError}
		</p>
	{/if}

	<section aria-labelledby="review-heading" class="mt-8 scroll-mt-24">
		<h2 id="review-heading" class="text-xl font-semibold">
			Review due
		</h2>
		{#if reviewDue.length === 0}
			<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
				Nothing due yet. Lessons come back here more than 7 days
				after you finish them.
			</p>
		{:else}
			<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
				Oldest first, up to 10.
			</p>
			<ul class="mt-3 flex flex-col gap-1">
				{#each reviewDue as lesson (lesson.trackId + "/" + lesson.lessonId)}
					<li>
						<a
							href={lessonHref(
								lesson.trackId,
								lesson.lessonId,
							) + "?review=1"}
							class="inline-flex min-h-11 flex-wrap items-center gap-1 rounded-md px-2 text-sm text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:decoration-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
						>
							<span class="font-medium">{lesson.title}</span>
							<span
								class="text-neutral-500 dark:text-neutral-400"
							>
								({conceptTitle(
									lesson.trackId,
									lesson.conceptId,
								)} · {trackOf(lesson.trackId)})
							</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section aria-labelledby="tracks-progress-heading" class="mt-8">
		<h2 id="tracks-progress-heading" class="text-xl font-semibold">
			Progress by track
		</h2>
		<div
			class="mt-3 overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-pine-800 dark:bg-pine-900"
		>
			<Table.Root>
				<Table.Header>
					<Table.Row class="hover-quiet">
						<Table.Head
							class="h-auto px-3 py-1.5 text-xs font-medium tracking-wide text-neutral-500 uppercase dark:text-neutral-400"
						>
							Track
						</Table.Head>
						<Table.Head
							class="h-auto px-3 py-1.5 text-xs font-medium tracking-wide text-neutral-500 uppercase dark:text-neutral-400"
						>
							Progress
						</Table.Head>
						<Table.Head
							class="h-auto px-3 py-1.5 text-xs font-medium tracking-wide text-neutral-500 uppercase dark:text-neutral-400"
						>
							Modules
						</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.tracks as track (track.id)}
						{@const total = trackLessons(track.id).length}
						{@const done = trackFinishedCount(track.id)}
						{@const pct =
							total > 0 ? Math.round((done / total) * 100) : 0}
						{@const modCount = (data.modulesByTrack[track.id] ?? [])
							.length}
						{@const tracksOpen = openTracks[track.id] ?? false}
						<Table.Row>
							<Table.Cell class="px-3 py-1 whitespace-normal">
								<a
									href={"/" + track.id}
									class="inline-flex min-h-11 max-w-full items-center font-medium underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
								>
									{track.title}
								</a>
							</Table.Cell>
							<Table.Cell class="px-3 py-1 whitespace-normal">
								<div class="flex items-center gap-2">
									<div
										class="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-neutral-200 dark:bg-pine-800 sm:min-w-24"
										role="progressbar"
										aria-valuenow={pct}
										aria-valuemin={0}
										aria-valuemax={100}
										aria-label={track.title +
											" progress, " +
											pct +
											" percent"}
									>
										<div
											class="h-full rounded-full bg-emerald-600"
											style="width: {pct}%"
										></div>
									</div>
									<span
										class="shrink-0 text-sm text-neutral-600 dark:text-neutral-400"
									>
										{done} of {total}
									</span>
								</div>
							</Table.Cell>
							<Table.Cell class="px-3 py-1 whitespace-normal">
								<Button
									type="button"
									variant="outline"
									size="sm"
									aria-expanded={tracksOpen}
									onclick={() => {
										openTracks[track.id] = !tracksOpen;
									}}
									class="min-h-11 px-3 text-sm hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
								>
									Modules ({modCount})
								</Button>
							</Table.Cell>
						</Table.Row>
						{#if tracksOpen}
							<Table.Row class="hover-quiet">
								<Table.Cell
									colspan={3}
									class="px-3 py-2 whitespace-normal"
								>
									<Collapsible.Root open={true}>
										<Collapsible.Content>
											<ul
												class="grid gap-1 sm:grid-cols-2"
											>
												{#each data.modulesByTrack[track.id] ?? [] as mod (mod.id)}
													<li>
														<a
															href={"/" +
																track.id +
																"/" +
																mod.id}
															aria-label={mod.title +
																": " +
																moduleFinishedCount(
																	track.id,
																	mod.id,
																	mod.lessons,
																) +
																" of " +
																mod.lessons.length +
																" finished"}
															class="flex min-h-11 items-center justify-between gap-2 rounded-md px-2 text-sm text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:decoration-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
														>
															<span
																class="font-medium"
															>
																{mod.title}
															</span>
															<span
																aria-hidden="true"
																class="shrink-0 text-neutral-500 dark:text-neutral-400"
															>
																{moduleFinishedCount(
																	track.id,
																	mod.id,
																	mod.lessons,
																) +
																	"/" +
																	mod.lessons.length}
															</span>
														</a>
													</li>
												{/each}
											</ul>
										</Collapsible.Content>
									</Collapsible.Root>
								</Table.Cell>
							</Table.Row>
						{/if}
					{/each}
				</Table.Body>
			</Table.Root>
		</div>
	</section>

	{#if recentFinished.length > 0}
		<section aria-labelledby="recent-heading" class="mt-8">
			<h2 id="recent-heading" class="text-xl font-semibold">
				Recently finished
			</h2>
			<ul class="mt-3 flex flex-col gap-1">
				{#each recentFinished as lesson (lesson.trackId + "/" + lesson.lessonId)}
					<li>
						<a
							href={lessonHref(lesson.trackId, lesson.lessonId)}
							class="inline-flex min-h-11 flex-wrap items-center gap-1 rounded-md px-2 text-sm text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:decoration-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
						>
							<span class="font-medium">{lesson.title}</span>
							<span
								class="text-neutral-500 dark:text-neutral-400"
							>
								({trackOf(
									lesson.trackId,
								)}{#if finishedDate(lesson.trackId, lesson.lessonId)}
									· {finishedDate(
										lesson.trackId,
										lesson.lessonId,
									)}{/if})
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section aria-labelledby="setup-data-heading" class="mt-8">
		<Collapsible.Root bind:open={setupOpen}>
			<h2 id="setup-data-heading" class="sr-only">Setup and data</h2>
			<Collapsible.Trigger
				class="group inline-flex min-h-11 items-center gap-3 rounded-md border border-neutral-300 px-4 font-semibold hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
			>
				<span>Setup and data</span>
				<span
					class="text-sm font-normal text-neutral-600 dark:text-neutral-400"
				>
					{setupOpen ? "Hide" : "Show"}
				</span>
				<ChevronDownIcon
					class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180"
					aria-hidden="true"
				/>
			</Collapsible.Trigger>
			<Collapsible.Content class="mt-4">
				<p
					class="max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
				>
					Companion, code runners, your data, AI help, and
					motion.
				</p>

				<div class="mt-8">
					<h3
						id="companion-settings"
						class="scroll-mt-24 text-lg font-semibold"
					>
						Companion
					</h3>
					{#if !tokenSaved}
						<p
							class="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
						>
							No companion token saved yet. Pair in any lesson
							under Companion, or use the box below. See the <a
								href="/setup/run#companion"
								class="text-emerald-800 underline hover:text-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300 dark:hover:text-emerald-200"
							>
								setup steps
							</a>.
						</p>
					{/if}
					<span
						class="mt-3 flex flex-wrap items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400"
					>
						<span
							aria-hidden="true"
							class="size-2.5 shrink-0 rounded-full {companionStatusDotClass(
								companionStatus.kind,
							)}"
						></span>
						<span>
							Companion: {companionStatusPhrase(
								companionStatus.kind,
							)}
						</span>
						<Button
							type="button"
							variant="outline"
							onclick={() => void retryCompanionCheck()}
							disabled={companionChecking}
							class="min-h-11 border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none 
						disabled:cursor-not-allowed disabled:opacity-40 dark:border-input dark:bg-pine-800 dark:text-neutral-100"
						>
							{companionChecking ? "Checking…" : "Retry check"}
						</Button>
					</span>
					<CompanionPairing
						onTokenSaved={() => {
							tokenSaved = !!getCompanionToken();
							void refreshDevices(false);
						}}
					/>
					<div
						class="mt-4 rounded-xl border border-neutral-200 bg-white p-4 dark:border-pine-800 dark:bg-pine-900"
					>
						<h4 class="font-medium">Sync progress and lessons</h4>
						<p
							class="mt-1 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
						>
							Keep progress and installed lessons the same on your
							phone and this computer through your companion.
						</p>
						{#if companionChecking}
							<p
								class="mt-2 text-sm text-neutral-600 dark:text-neutral-400"
							>
								Checking companion…
							</p>
						{:else if !tokenSaved}
							<p
								class="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
							>
								No companion token saved in this browser yet. <a
									href="/setup/run#companion"
									class="text-emerald-800 underline hover:text-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300 dark:hover:text-emerald-200"
								>
									Pair the companion
								</a> first, then sync here.
							</p>
						{:else}
							<div class="mt-2 flex flex-wrap items-center gap-3">
								<Button
									type="button"
									variant="outline"
									onclick={() => void syncNow()}
									disabled={syncing ||
										companionStatus.kind !== "ok"}
									class="min-h-11 border-neutral-300 px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 dark:border-input"
								>
									{syncing ? "Syncing…" : "Sync now"}
								</Button>
								<p
									class="text-sm text-neutral-600 dark:text-neutral-400"
									aria-live="polite"
								>
									{syncMessage}
								</p>
							</div>
						{/if}
						{#if devices.length > 0}
							<div class="mt-3">
								<h5 class="text-sm font-medium">Connected devices</h5>
								<ul
									class="mt-1 list-disc space-y-1 pl-5 text-sm text-neutral-600 dark:text-neutral-400"
								>
									{#each devices as d (d.id)}
										<li>
											{d.label}{d.origin === currentOrigin
												? " (this device)"
												: ""} · last seen {formatDeviceLastSeen(d.lastSeen)}
										</li>
									{/each}
								</ul>
							</div>
						{/if}
						<p
							class="mt-2 max-w-2xl text-xs leading-relaxed text-neutral-500 dark:text-neutral-400"
						>
							Works when both devices point at the same companion
							(over Tailscale https or your LAN http) and each has
							progress in its own browser. Progress saved on your
							phone stays on your phone until it syncs.
						</p>
					</div>
					<h3
						id="runner-heading"
						class="mt-8 scroll-mt-24 text-lg font-semibold"
					>
						Code runners
					</h3>
					<div
						class="mt-3 rounded-xl border border-neutral-200 bg-white p-4 dark:border-pine-800 dark:bg-pine-900"
					>
						<RunnerStatus />
					</div>
				</div>
				<section
					id="your-data"
					aria-labelledby="your-data-heading"
					class="mt-8 scroll-mt-24"
				>
					<h3 id="your-data-heading" class="text-lg font-semibold">
						Your data
					</h3>
					<div class="mt-4">
						<div class="flex flex-wrap gap-2">
							<Button
								type="button"
								variant="default"
								onclick={() => void exportProgress()}
								class="min-h-11 px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
							>
								Export progress
							</Button>
							<Button
								type="button"
								variant="outline"
								onclick={() => void copyProgressJson()}
								class="min-h-11 border-neutral-300 px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-input"
							>
								Copy progress JSON
							</Button>
						</div>
						<p
							class="mt-2 text-sm text-neutral-600 dark:text-neutral-400"
						>
							Clearing browser data deletes progress on this
							device.
						</p>
					</div>

					<div
						class="mt-6 border-t border-neutral-200 pt-6 dark:border-pine-800"
					>
						<h4 class="font-medium">Progress file</h4>
						<div class="mt-2 flex flex-wrap gap-2">
							<label
								class="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-neutral-300 px-4 py-2 focus-within:ring-2 focus-within:ring-emerald-700 dark:border-input"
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
						{#if progressImportError}
							<p
								class="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
								role="alert"
							>
								{progressImportError} Your current progress is untouched.
							</p>
						{/if}
						<p class="sr-only" aria-live="polite">
							{progressImportPending
								? "Import ready: " +
									progressCounts(progressImportPending)
										.finished +
									" finished-lesson records, " +
									progressCounts(progressImportPending)
										.answers +
									" answers in the file. Choose merge or replace, then confirm."
								: ""}
						</p>
						{#if progressImportPending}
							{@const counts = progressCounts(
								progressImportPending,
							)}
							<div
								class="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950"
							>
								<fieldset>
									<legend
										class="text-sm font-medium text-amber-950 dark:text-amber-100"
									>
										How should this file be applied?
									</legend>
									<label
										class="mt-2 flex min-h-11 cursor-pointer items-start gap-2 text-sm text-amber-950 dark:text-amber-100"
									>
										<input
											type="radio"
											name="progress-import-mode"
											value="merge"
											bind:group={progressImportMode}
											class="mt-1 size-4 shrink-0 accent-emerald-700"
										/>
										<span>
											<span class="font-medium">
												Merge with current progress
											</span> (recommended). Keeps the newer
											copy of each lesson and answer.
										</span>
									</label>
									<label
										class="mt-1 flex min-h-11 cursor-pointer items-start gap-2 text-sm text-amber-950 dark:text-amber-100"
									>
										<input
											type="radio"
											name="progress-import-mode"
											value="replace"
											bind:group={progressImportMode}
											class="mt-1 size-4 shrink-0 accent-emerald-700"
										/>
										<span>
											<span class="font-medium">
												Replace everything
											</span>. The file becomes your
											progress.
										</span>
									</label>
								</fieldset>
								{#if progressImportMode === "merge"}
									<p
										class="mt-2 text-sm text-amber-950 dark:text-amber-100"
									>
										Import {counts.finished} finished-lesson
										records and {counts.answers} answers. Merge
										keeps the newer copy of each lesson and answer
										and keeps your lesson positions.
									</p>
								{:else}
									<p
										class="mt-2 text-sm text-amber-950 dark:text-amber-100"
									>
										Import {counts.finished} finished-lesson
										records and {counts.answers} answers? This
										replaces your current progress.
									</p>
									<p
										class="mt-1 text-sm text-amber-950 dark:text-amber-100"
									>
										Demo pick and lesson positions also
										reset. They are not in the file.
									</p>
									<p
										class="mt-1 text-sm text-amber-950 dark:text-amber-100"
									>
										Theme choice, companion token, and port
										stay. Motion comes from the file, or
										resets to system if the file has none.
									</p>
								{/if}
								<div class="mt-2 flex flex-wrap gap-2">
									<Button
										type="button"
										variant="default"
										onclick={() => void confirmImport()}
										class="min-h-11 px-3 py-1.5 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
									>
										{progressImportMode === "merge"
											? "Merge import"
											: "Replace import"}
									</Button>
									<Button
										type="button"
										variant="outline"
										onclick={() =>
											(progressImportPending = null)}
										class="min-h-11 border-neutral-300 px-3 py-1.5 text-sm hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-transparent"
									>
										Cancel
									</Button>
								</div>
							</div>
						{/if}
					</div>

					<div
						class="mt-6 border-t border-neutral-200 pt-6 dark:border-pine-800"
					>
						<h4 class="font-medium">Reset</h4>
						{#if progressResetConfirm}
							<div
								class="mt-2 rounded-xl border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950"
							>
								<p
									class="text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
								>
									Delete finished lessons, answers, and
									settings saved in this browser? This
									includes motion, demo pick, and lesson
									positions.
								</p>
								<p
									class="mt-1 text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
								>
									Theme choice, companion token, and port
									stay. They are saved outside progress
									storage.
								</p>
								<div class="mt-2 flex flex-wrap gap-2">
									<Button
										type="button"
										variant="destructive"
										onclick={() => void confirmReset()}
										class="min-h-11 bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800 focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:bg-red-700 dark:text-white dark:hover:bg-red-800"
									>
										Yes, reset progress
									</Button>
									<Button
										type="button"
										variant="outline"
										onclick={() =>
											(progressResetConfirm = false)}
										class="min-h-11 border-red-300 px-3 py-1.5 text-sm hover:bg-red-50 hover:text-inherit focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:border-red-800 dark:bg-transparent dark:hover:bg-red-950"
									>
										Cancel
									</Button>
								</div>
							</div>
						{:else}
							<Button
								type="button"
								variant="outline"
								onclick={() => (progressResetConfirm = true)}
								class="mt-2 min-h-11 border-red-700 px-4 py-2 text-red-800 hover:bg-red-50 hover:text-red-800 focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:text-red-300 dark:hover:bg-red-950 dark:hover:text-red-300"
							>
								Reset progress
							</Button>
						{/if}
					</div>
				</section>
				<div class="mt-8">
					<h3 id="build-lessons-heading" class="scroll-mt-24 text-lg font-semibold">
						Build your own lessons
					</h3>
					<p class="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
						Copy the prompt, paste the AI reply, and the app adds the lessons. Start on the <a href="/setup/build" class="text-emerald-800 underline hover:text-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300 dark:hover:text-emerald-200">Build your own lessons</a> page.
					</p>
				</div>
				<section
					id="ai-settings"
					aria-labelledby="ai-settings-heading"
					class="mt-8 scroll-mt-24"
				>
					<h3 id="ai-settings-heading" class="text-lg font-semibold">
						AI help (your own key)
					</h3>
					<div class="mt-4 flex max-w-2xl flex-col gap-4">
						<div>
							<Label
								for="ai-base-url"
								class="leading-5 font-medium"
							>
								Base URL
							</Label>
							<Input
								id="ai-base-url"
								type="text"
								bind:value={aiBaseUrl}
								oninput={() => markAiDirty("baseUrl")}
								placeholder="https://api.openai.com/v1"
								class="mt-1 min-h-11 w-full border-neutral-300 bg-white px-3 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
							/>
						</div>
						<div>
							<Label for="ai-model" class="leading-5 font-medium">
								Model
							</Label>
							<Input
								id="ai-model"
								type="text"
								bind:value={aiModel}
								oninput={() => markAiDirty("model")}
								placeholder="For example gpt-4o-mini"
								class="mt-1 min-h-11 w-full border-neutral-300 bg-white px-3 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
							/>
						</div>
						<div>
							<Label for="ai-key" class="leading-5 font-medium">
								API key
							</Label>
							<div class="mt-1 flex gap-2">
								<Input
									id="ai-key"
									type={aiKeyVisible ? "text" : "password"}
									autocomplete="off"
									bind:value={aiKey}
									oninput={() => markAiDirty("key")}
									class="min-h-11 w-auto min-w-0 flex-1 border-neutral-300 bg-white px-3 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
								/>
								<Button
									type="button"
									variant="outline"
									onclick={() =>
										(aiKeyVisible = !aiKeyVisible)}
									aria-pressed={aiKeyVisible}
									aria-label={aiKeyVisible
										? "Hide API key"
										: "Show API key"}
									class="min-h-11 min-w-11 shrink-0 border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
								>
									{aiKeyVisible ? "Hide" : "Show"}
								</Button>
							</div>
						</div>
						<div>
							<Label
								for="ai-instructions"
								class="leading-5 font-medium"
							>
								Your instructions (optional)
							</Label>
							<Textarea
								id="ai-instructions"
								bind:value={aiInstructions}
								oninput={() => markAiDirty("instructions")}
								rows={2}
								class="field-sizing-fixed mt-1 border-neutral-300 bg-white p-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
							/>
						</div>
					</div>
					<div class="mt-4 flex flex-wrap gap-2">
						<Button
							type="button"
							variant="default"
							onclick={saveAiSettings}
							class="min-h-11 px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
						>
							Save
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled={aiTesting}
							onclick={() => void testAiConnection()}
							class="min-h-11 border-neutral-300 bg-white px-4 py-2 font-medium text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 dark:border-input dark:bg-pine-800 dark:text-neutral-100"
						>
							{aiTesting
								? "Testing connection..."
								: "Test connection"}
						</Button>
						<Button
							type="button"
							variant="outline"
							onclick={clearAiSettings}
							class="min-h-11 border-neutral-300 px-4 py-2 hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-transparent"
						>
							Clear saved key
						</Button>
					</div>
					<p
						class="mt-3 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400"
					>
						Your key stays only in this browser. It is never sent to
						Stepwise. It is not included in progress export.
						Requests go directly to the base URL you set above.
						Lesson context uses a fixed allowlist. Hidden lesson
						data is not sent. That includes solutions, tests,
						answers, and why fields. Your question goes to your
						provider. Your current code or picks for this step go to
						your provider. The conversation goes to your provider
						too.
					</p>
					{#if aiError}<p
							class="mt-3 max-w-2xl rounded-xl bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
							role="alert"
						>
							{aiError}
						</p>{/if}
				</section>
				<section aria-labelledby="motion-heading" class="mt-8">
					<h3
						id="motion-heading"
						class="scroll-mt-24 text-lg font-semibold"
					>
						Motion
					</h3>
					<div
						role="group"
						aria-label="Reduced motion"
						class="mt-2 inline-flex rounded-xl border border-neutral-300 bg-white p-0.5 dark:border-input dark:bg-pine-800"
					>
						{#each motionOptions as option (option.value)}
							<Button
								type="button"
								variant="ghost"
								aria-pressed={reducedMotion === option.value}
								onclick={() => applyMotion(option.value)}
								class="min-h-11 rounded-md px-3 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none {reducedMotion ===
								option.value
									? 'bg-neutral-900 text-white hover-invert dark:bg-neutral-100 dark:text-neutral-900'
									: 'hover-quiet hover:text-emerald-700'}"
							>
								{option.label}
							</Button>
						{/each}
					</div>
					<p
						class="mt-1 text-xs text-neutral-500 dark:text-neutral-400"
					>
						System follows your OS. Reduce makes motion almost
						instant.
					</p>
				</section>
			</Collapsible.Content>
		</Collapsible.Root>
	</section>
	{:else}
		<!-- min-h-dvh keeps the footer below the fold until the real page
		     renders, so it cannot shift into view when the content grows. -->
		<div class="mt-8 min-h-dvh space-y-6" aria-hidden="true">
			<div class="h-36 animate-pulse rounded-xl bg-neutral-200/70 dark:bg-pine-800/70"></div>
			<div class="space-y-3">
				<div class="h-7 w-32 animate-pulse rounded-md bg-neutral-200/70 dark:bg-pine-800/70"></div>
				<div class="h-5 w-2/3 animate-pulse rounded-md bg-neutral-200/70 dark:bg-pine-800/70"></div>
			</div>
			<div class="space-y-3">
				<div class="h-7 w-44 animate-pulse rounded-md bg-neutral-200/70 dark:bg-pine-800/70"></div>
				<div class="h-56 animate-pulse rounded-xl bg-neutral-200/70 dark:bg-pine-800/70"></div>
			</div>
		</div>
		<p class="sr-only" role="status">Loading your progress…</p>
	{/if}
</main>

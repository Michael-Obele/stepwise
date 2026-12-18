<script lang="ts">
	import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import { onMount, tick } from "svelte";
	import RunnerStatus from "#lib/components/RunnerStatus.svelte";
	import SavingStatus from "#lib/components/SavingStatus.svelte";
	import * as Collapsible from "#lib/components/ui/collapsible/index.js";
	import * as Table from "#lib/components/ui/table/index.js";
	import * as Tabs from "#lib/components/ui/tabs/index.js";
	import * as Select from "#lib/components/ui/select/index.js";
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
		lessonSchema,
		moduleSchema,
		trackSchema,
		v,
	} from "#lib/content/schema";
	import {
		isPackJson,
		parsePack,
		parseSingleLessonPaste,
		parseSingleModulePaste,
		type PasteCatalog,
		type PasteSelectedModule,
	} from "#lib/content/pack";
	import { createZipBlob } from "#lib/content/zip";
	import {
		companionBaseUrl,
		getCompanionToken,
	} from "#lib/runner/clientRun";
	import { syncProgressWithCompanion } from "#lib/runner/progressSync";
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
	let autoSyncRan = false;
	let setupOpen = $state(true);
	let openTracks = $state<Record<string, boolean>>({});
	const SETUP_HASHES = [
		"your-data",
		"companion-settings",
		"runner-heading",
		"import-curriculum",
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
	// Device-to-device sync: this browser posts its progress to the companion,
	// merges the merged copy that comes back, and refreshes the lists below.
	// Auto-sync runs once per page load when the companion is connected and
	// stays quiet; the button reports through toasts.
	async function syncNow(options: { silent?: boolean } = {}): Promise<void> {
		if (syncing) return;
		const silent = options.silent === true;
		syncing = true;
		syncMessage = "";
		const loadingId = silent
			? undefined
			: toast.loading("Syncing progress...");
		let synced = false;
		try {
			const result = await syncProgressWithCompanion();
			if (result.kind === "ok") {
				synced = true;
				syncMessage =
					"Progress synced: " +
					result.counts.finished +
					(result.counts.finished === 1
						? " finished lesson, "
						: " finished lessons, ") +
					result.counts.answers +
					(result.counts.answers === 1 ? " answer." : " answers.");
				if (!silent) toast.success(syncMessage);
			} else {
				syncMessage = result.message;
				if (!silent) toast.error(result.message);
			}
		} catch (err) {
			syncMessage =
				"Progress sync failed: " +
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

	let finishedRecords = $state<FinishedRecord[]>([]);
	let answerRecords = $state<AnswerRecord[]>([]);
	let storageError = $state("");
	// Progress file import/reset, moved from the landing Settings section.
	// Prefixed state: plain importError already belongs to curriculum import below.
	let progressImportPending = $state<ProgressExport | null>(null);
	let progressImportMode = $state<"merge" | "replace">("merge");
	let progressImportError = $state("");
	let progressImportMessage = $state("");
	let progressResetConfirm = $state(false);
	let progressCopyState = $state<"idle" | "copied">("idle");
	let progressCopyError = $state("");
	let progressCopyTimer: ReturnType<typeof setTimeout> | undefined;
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
	let aiStatus = $state("");
	let aiTesting = $state(false);
	let aiKeyVisible = $state(false);
	// AI settings load synchronously in onMount (before any await) so typed
	// values are never overwritten; dirtied fields keep the user's typing.
	let aiLoaded = $state(false);
	// Paste-text autosave gate: pasteText itself loads synchronously at its
	// declaration below (guarded localStorage read), so no typing can be
	// clobbered by a late load; this flag only keeps the autosave effect
	// from running before onMount has opened the gate.
	let pasteLoaded = $state(false);
	const DASHBOARD_PASTE_KEY = "stepwise:dashboard-paste";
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
		pasteLoaded = true;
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
	});

	// Curriculum import: files are validated in the browser, then written by the
	// loopback companion into the local ./content folder. Nothing reaches a server.
	interface StagedFile {
		rawPath: string;
		path: string;
		text: string;
		ok: boolean;
		reason: string;
	}
	interface ImportResult {
		written: string[];
		rejected: Array<{ path: string; reason: string }>;
		targetDir?: string;
	}

	const CURRICULUM_PATH =
		/^[a-z0-9][a-z0-9-]*\/(track\.json|README\.md|modules\/[a-z0-9-]+\/(module\.json|lessons\/[a-z0-9-]+\.json))$/;

	let staged = $state<StagedFile[]>([]);
	let importing = $state(false);
	let importError = $state("");
	let companionDown = $state(false);
	let importResult = $state<ImportResult | null>(null);
	let pasteText = $state(
		(() => {
			try {
				return typeof localStorage === "undefined"
					? ""
					: (localStorage.getItem(DASHBOARD_PASTE_KEY) ?? "");
			} catch {
				return "";
			}
		})(),
	);
	// Debounced autosave of the paste box only. Staged files are deliberately
	// NOT persisted: their contents can exceed storage limits.
	$effect(() => {
		const text = pasteText;
		if (!pasteLoaded) return;
		const timer = setTimeout(() => {
			try {
				if (text.length > 0)
					localStorage.setItem(DASHBOARD_PASTE_KEY, text);
				else localStorage.removeItem(DASHBOARD_PASTE_KEY);
			} catch {
				// Storage unavailable: the paste simply does not persist.
			}
		}, 400);
		return () => clearTimeout(timer);
	});
	let pasteError = $state("");
	let pasteTrackId = $state("");
	let pasteModuleId = $state("");
	let importTab = $state<"paste" | "files">("paste");
	const pasteTrackItems = $derived([
		{ value: "", label: "Auto (only track)" },
		...data.tracks.map((track) => ({
			value: track.id,
			label: track.title,
		})),
	]);
	const pasteModuleItems = $derived.by(() => {
		const autoItem = {
			value: "",
			label: "Auto (from concept or existing id)",
		};
		const newItem = { value: "__new__", label: "Add new module…" };
		if (pasteTrackId) {
			return [
				autoItem,
				...(data.modulesByTrack[pasteTrackId] ?? []).map((mod) => ({
					value: `${pasteTrackId}/${mod.id}`,
					label: mod.title,
				})),
				newItem,
			];
		}
		return [
			autoItem,
			...data.tracks.flatMap((track) =>
				(data.modulesByTrack[track.id] ?? []).map((mod) => ({
					value: `${track.id}/${mod.id}`,
					label: mod.title,
				})),
			),
			newItem,
		];
	});

	function normalizePath(raw: string): string {
		return raw
			.replace(/\\/g, "/")
			.replace(/^\.\//, "")
			.replace(/^content\//, "");
	}

	function validateStaged(rawPath: string, text: string): StagedFile {
		const path = normalizePath(rawPath);
		const base: StagedFile = { rawPath, path, text, ok: true, reason: "" };
		if (text.length > 1024 * 1024) {
			return { ...base, ok: false, reason: "File is over 1 MB." };
		}
		if (!CURRICULUM_PATH.test(path)) {
			return {
				...base,
				ok: false,
				reason: "Path must look like <track>/track.json, <track>/README.md, <track>/modules/<module>/module.json, or <track>/modules/<module>/lessons/<lesson>.json.",
			};
		}
		if (path.endsWith("/README.md")) {
			return base;
		}
		let parsed: unknown;
		try {
			parsed = JSON.parse(text);
		} catch (err) {
			return {
				...base,
				ok: false,
				reason:
					"Not valid JSON: " +
					(err instanceof Error ? err.message : String(err)),
			};
		}
		const schema = path.endsWith("/track.json")
			? trackSchema
			: path.endsWith("/module.json")
				? moduleSchema
				: lessonSchema;
		const result = v.safeParse(schema, parsed);
		if (!result.success) {
			const issue = result.issues[0];
			const at =
				issue?.path?.map((p) => String(p.key)).join(".") || "(root)";
			return {
				...base,
				ok: false,
				reason:
					"Schema: " + at + " " + (issue?.message ?? "wrong shape"),
			};
		}
		return base;
	}

	async function stageFiles(list: FileList | File[] | null): Promise<void> {
		if (!list || list.length === 0) return;
		importResult = null;
		importError = "";
		companionDown = false;
		const next: StagedFile[] = [];
		for (const file of Array.from(list)) {
			const rel =
				file.webkitRelativePath && file.webkitRelativePath.length > 0
					? file.webkitRelativePath
					: file.name;
			if (staged.length + next.length >= 1000) {
				next.push({
					rawPath: rel,
					path: normalizePath(rel),
					text: "",
					ok: false,
					reason: "Batch limit is 1000 files; this file was not staged.",
				});
				continue;
			}
			const text = await file.text();
			if (isPackJson(text)) {
				const parsed = parsePack(text);
				if (!parsed.ok) {
					next.push({
						rawPath: rel,
						path: normalizePath(rel),
						text,
						ok: false,
						reason: parsed.error,
					});
					continue;
				}
				for (const expanded of parsed.files) {
					if (staged.length + next.length >= 1000) {
						next.push({
							rawPath: rel,
							path: expanded.path,
							text: "",
							ok: false,
							reason: "Batch limit is 1000 files; this file was not staged.",
						});
						continue;
					}
					next.push(validateStaged(expanded.path, expanded.content));
				}
				continue;
			}
			next.push(validateStaged(rel, text));
		}
		staged = [...staged, ...next];
	}

	function folderAttr(node: HTMLInputElement) {
		node.setAttribute("webkitdirectory", "");
	}

	const okCount = $derived(staged.filter((f) => f.ok).length);

	// Paste import reuses the same staged pipeline as a picked pack file:
	// a full pack expands via parsePack, then validateStaged per expanded
	// file with the same batch cap and reasons. A single lesson or module
	// paste resolves to the file or files it derives (a new lesson also
	// stages its updated module file; a new module also stages its lesson
	// files and the updated track file). The pasted text stays in
	// the box after a successful staging so it can be edited and staged again.
	function parsePastedPack(): void {
		const text = pasteText.trim();
		if (!text) {
			pasteError = "Paste pack JSON first.";
			return;
		}
		if (!isPackJson(text)) {
			const pasteCatalog: PasteCatalog = {
				lessons: data.catalogLessons,
				modules: Object.entries(data.modulesByTrack).flatMap(
					([trackId, mods]) =>
						mods.map((m) => ({
							trackId,
							moduleId: m.id,
							conceptIds: m.concepts.map((c) => c.id),
							lessonIds: m.lessons,
							module: m,
						})),
				),
				tracks: data.tracks.map((t) => ({
					trackId: t.id,
					moduleIds: t.modules,
					trackFile: t,
				})),
			};
			const selectedParts = pasteModuleId ? pasteModuleId.split("/") : [];
			const selectedModule: PasteSelectedModule =
				pasteModuleId === "__new__"
					? "new-module"
					: selectedParts.length === 2
						? {
								trackId: selectedParts[0] ?? "",
								moduleId: selectedParts[1] ?? "",
							}
						: null;
			let peek: unknown;
			try {
				peek = JSON.parse(text);
			} catch {
				// Let the lesson resolver produce the canonical not-JSON error.
				const resolved = parseSingleLessonPaste(
					text,
					pasteCatalog,
					pasteTrackId || null,
					selectedModule,
				);
				pasteError = resolved.ok
					? "That does not look like a pack, one lesson, or one module. Paste stepwise-pack JSON, one lesson JSON, or one module.json."
					: resolved.error;
				return;
			}
			const record =
				typeof peek === "object" &&
				peek !== null &&
				!Array.isArray(peek)
					? (peek as Record<string, unknown>)
					: null;
			const resolved =
				record && Array.isArray(record.steps)
					? parseSingleLessonPaste(
							text,
							pasteCatalog,
							pasteTrackId || null,
							selectedModule,
						)
					: record &&
						  Array.isArray(record.concepts) &&
						  Array.isArray(record.lessons)
						? parseSingleModulePaste(
								text,
								pasteCatalog,
								pasteTrackId || null,
								selectedModule,
							)
						: null;
			if (!resolved) {
				pasteError =
					"That does not look like a pack, one lesson, or one module. Paste stepwise-pack JSON, one lesson JSON, or one module.json.";
				return;
			}
			if (!resolved.ok) {
				pasteError = resolved.error;
				return;
			}
			pasteError = "";
			importResult = null;
			importError = "";
			companionDown = false;
			const next: StagedFile[] = [];
			for (const f of resolved.files) {
				if (staged.length + next.length >= 1000) {
					next.push({
						rawPath: "pasted pack",
						path: f.path,
						text: "",
						ok: false,
						reason: "Batch limit is 1000 files; this file was not staged.",
					});
					continue;
				}
				next.push(validateStaged(f.path, f.content));
			}
			staged = [...staged, ...next];
			return;
		}
		const parsed = parsePack(text);
		if (!parsed.ok) {
			pasteError = parsed.error;
			return;
		}
		pasteError = "";
		importResult = null;
		importError = "";
		companionDown = false;
		const next: StagedFile[] = [];
		for (const expanded of parsed.files) {
			if (staged.length + next.length >= 1000) {
				next.push({
					rawPath: "pasted pack",
					path: expanded.path,
					text: "",
					ok: false,
					reason: "Batch limit is 1000 files; this file was not staged.",
				});
				continue;
			}
			next.push(validateStaged(expanded.path, expanded.content));
		}
		staged = [...staged, ...next];
	}

	// Zip fallback for when no companion can take the staged files (no token
	// saved, or the last import attempt failed unreachable/origin). Shown
	// whenever ready staged files exist; entries are the staged paths.
	function downloadStagedZip(): void {
		const files: Record<string, string> = {};
		for (const f of staged.filter((file) => file.ok))
			files[f.path] = f.text;
		const blob = createZipBlob(files);
		const url = URL.createObjectURL(blob);
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = "stepwise-pack-files.zip";
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		URL.revokeObjectURL(url);
	}

	async function doImport(): Promise<void> {
		const ready = staged.filter((f) => f.ok);
		if (ready.length === 0) return;
		importError = "";
		importResult = null;
		companionDown = false;
		const token = getCompanionToken();
		if (!token) {
			companionDown = true;
			importError =
				"No companion token is saved in this browser yet. Pair the companion first in any lesson Companion section (see the setup companion section), or copy the files by hand using the steps below.";
			return;
		}
		const files: Record<string, string> = {};
		for (const f of ready) files[f.path] = f.text;
		importing = true;
		try {
			const response = await fetch(
				companionBaseUrl() + "/import-curriculum",
				{
					method: "POST",
					headers: {
						"content-type": "application/json",
						"x-stepwise-token": token,
					},
					body: JSON.stringify({ files }),
				},
			);
			if (!response.ok) {
				let message =
					"Companion answered status " + response.status + ".";
				try {
					const body = (await response.json()) as {
						message?: string;
						error?: string;
						origin?: string;
						configPath?: string;
					};
					if (body.message) message = body.message;
					if (
						body.error === "origin-not-allowed" ||
						message.includes("not in allowedOrigins")
					) {
						let origin =
							typeof body.origin === "string" ? body.origin : "";
						let configPath =
							typeof body.configPath === "string"
								? body.configPath
								: "";
						if (!origin || !configPath) {
							const match = message.match(
								/^Origin (.+?) is not in allowedOrigins in (.+)$/,
							);
							if (match) {
								origin = origin || match[1];
								configPath = configPath || match[2];
							}
						}
						message +=
							' Add "' +
							(origin || "(unknown origin)") +
							'" to allowedOrigins in ' +
							(configPath || "the companion config file") +
							", save the config, and restart the companion.";
					}
				} catch {
					// keep the status message
				}
				importError = message;
				return;
			}
			importResult = (await response.json()) as ImportResult;
		} catch {
			companionDown = true;
			importError =
				"The companion did not answer at " +
				companionBaseUrl() +
				". Start it with stepwise-companion (curl install), bun stepwise-companion.mjs (downloaded file), or bun run companion (repo clone), or copy the files by hand using the steps below.";
		} finally {
			importing = false;
		}
	}

	function saveAiSettings(): void {
		aiError = "";
		aiStatus = "";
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
			aiStatus = "Saved in this browser only.";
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
		aiStatus = "";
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
			aiStatus = "Connected. Your AI replied.";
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
		aiStatus = "";
		if (removed) {
			aiStatus = "Saved key and settings removed from this browser.";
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
		progressImportMessage = "";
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
		progressCopyError = "";
		try {
			await navigator.clipboard.writeText(await progressExportText());
			progressCopyState = "copied";
			if (progressCopyTimer) clearTimeout(progressCopyTimer);
			progressCopyTimer = setTimeout(
				() => (progressCopyState = "idle"),
				2500,
			);
		} catch (err) {
			progressCopyState = "idle";
			progressCopyError =
				"Could not copy progress JSON: " +
				(err instanceof Error ? err.message : String(err));
		}
	}

	async function confirmImport(): Promise<void> {
		if (!progressImportPending) return;
		// progressImportPending is $state: IndexedDB cannot clone reactive
		// proxies, so save a plain snapshot (svelte-idb put throws otherwise).
		const payload = $state.snapshot(progressImportPending);
		progressImportError = "";
		try {
			if (progressImportMode === "merge") {
				const { counts } = await mergeProgressIntoDb(payload);
				progressImportMessage =
					"Merged. " +
					counts.finished +
					" finished-lesson records and " +
					counts.answers +
					" answers are now saved.";
			} else {
				const counts = progressCounts(payload);
				await replaceProgress(payload);
				progressImportMessage =
					counts.finished +
					" finished-lesson records, " +
					counts.answers +
					" answers imported from the file.";
			}
		} catch (err) {
			progressImportError =
				err instanceof Error ? err.message : String(err);
			return;
		}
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

	{#if mounted && finishedRecords.length === 0 && answerRecords.length === 0}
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
					class="inline-flex min-h-11 items-center rounded-md bg-neutral-900 px-4 py-2 font-medium text-white hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
				>
					Pick a language
				</a>
			</div>
			<div class="mt-3 flex flex-wrap gap-2">
				<a
					href="/setup/run"
					class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
				>
					Run code on your machine
				</a>
				<a
					href="/#build-ai"
					class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
				>
					Build with AI
				</a>
				<a
					href="/setup"
					class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
				>
					Setup page
				</a>
			</div>
		</section>
	{:else if mounted && continueLesson}
		<section aria-labelledby="continue-heading" class="mt-8">
			<h2 id="continue-heading" class="sr-only">Continue</h2>
			<a
				href={lessonHref(
					continueLesson.trackId,
					continueLesson.lessonId,
				)}
				class="flex min-h-11 items-center justify-between gap-4 rounded-xl border border-emerald-700/60 bg-emerald-50 px-4 py-3 shadow-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-emerald-950"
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

	{#if mounted}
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
								class="inline-flex min-h-11 flex-wrap items-center gap-1 rounded-md px-2 text-sm text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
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
	{/if}

	<section aria-labelledby="tracks-progress-heading" class="mt-8">
		<h2 id="tracks-progress-heading" class="text-xl font-semibold">
			Progress by track
		</h2>
		<div
			class="mt-3 overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-pine-800 dark:bg-pine-900"
		>
			<Table.Root>
				<Table.Header>
					<Table.Row class="hover:bg-transparent">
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
						{@const done = mounted
							? trackFinishedCount(track.id)
							: 0}
						{@const pct =
							total > 0 ? Math.round((done / total) * 100) : 0}
						{@const modCount = (data.modulesByTrack[track.id] ?? [])
							.length}
						{@const tracksOpen = openTracks[track.id] ?? false}
						<Table.Row>
							<Table.Cell class="px-3 py-1 whitespace-normal">
								<a
									href={"/" + track.id}
									class="inline-flex min-h-11 max-w-full items-center font-medium underline decoration-emerald-700/40 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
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
										{#if mounted}{done} of {total}{:else}Loading
											progress…{/if}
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
									class="min-h-11 px-3 text-sm hover:bg-transparent hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:hover:bg-transparent"
								>
									Modules ({modCount})
								</Button>
							</Table.Cell>
						</Table.Row>
						{#if tracksOpen}
							<Table.Row class="hover:bg-transparent">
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
															aria-label={mounted
																? mod.title +
																	": " +
																	moduleFinishedCount(
																		track.id,
																		mod.id,
																		mod.lessons,
																	) +
																	" of " +
																	mod.lessons
																		.length +
																	" finished"
																: mod.title}
															class="flex min-h-11 items-center justify-between gap-2 rounded-md px-2 text-sm text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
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
																{mounted
																	? moduleFinishedCount(
																			track.id,
																			mod.id,
																			mod.lessons,
																		) +
																		"/" +
																		mod
																			.lessons
																			.length
																	: ""}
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

	{#if mounted && recentFinished.length > 0}
		<section aria-labelledby="recent-heading" class="mt-8">
			<h2 id="recent-heading" class="text-xl font-semibold">
				Recently finished
			</h2>
			<ul class="mt-3 flex flex-col gap-1">
				{#each recentFinished as lesson (lesson.trackId + "/" + lesson.lessonId)}
					<li>
						<a
							href={lessonHref(lesson.trackId, lesson.lessonId)}
							class="inline-flex min-h-11 flex-wrap items-center gap-1 rounded-md px-2 text-sm text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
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
				class="group gap-2 inline-flex min-h-11 items-center gap-3 rounded-md border border-neutral-300 px-4 font-semibold focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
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
					Companion, code runners, your data, import, AI help, and
					motion.
				</p>

				<div class="mt-8">
					<h3
						id="companion-settings"
						class="scroll-mt-24 text-lg font-semibold"
					>
						Companion
					</h3>
					{#if mounted && !tokenSaved}
						<p
							class="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
						>
							No companion token saved yet. Pair in any lesson
							under Companion, or use the box below. See the <a
								href="/setup/run#companion"
								class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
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
							class="min-h-11 border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-white  focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none 
						disabled:cursor-not-allowed disabled:opacity-40 dark:border-input dark:bg-pine-800 dark:text-neutral-100 dark:hover:bg-pine-800"
						>
							{companionChecking ? "Checking…" : "Retry check"}
						</Button>
					</span>
					<CompanionPairing
						onTokenSaved={() => {
							tokenSaved = !!getCompanionToken();
						}}
					/>
					<div
						class="mt-4 rounded-xl border border-neutral-200 bg-white p-4 dark:border-pine-800 dark:bg-pine-900"
					>
						<h4 class="font-medium">Sync progress</h4>
						<p
							class="mt-1 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
						>
							Keep progress the same on your phone and this
							computer through your companion.
						</p>
						{#if !mounted}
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
									class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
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
								onclick={() => void downloadProgressExport()}
								class="min-h-11 bg-neutral-900 px-4 py-2 font-medium text-white hover:bg-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-100"
							>
								Export progress
							</Button>
							<Button
								type="button"
								variant="outline"
								onclick={() => void copyProgressJson()}
								class="min-h-11 border-neutral-300 px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-input"
							>
								{progressCopyState === "copied"
									? "Copied"
									: "Copy progress JSON"}
							</Button>
						</div>
						<p
							class="mt-2 text-sm text-neutral-600 dark:text-neutral-400"
						>
							Clearing browser data deletes progress on this
							device.
						</p>
						{#if progressCopyError}
							<p
								class="mt-2 rounded-xl bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
								role="alert"
							>
								{progressCopyError}
							</p>
						{/if}
						<p class="sr-only" aria-live="polite">
							{progressCopyState === "copied"
								? "Progress JSON copied to the clipboard."
								: ""}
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
						{#if progressImportMessage}
							<p
								class="mt-3 text-sm text-emerald-800 dark:text-emerald-300"
								aria-live="polite"
							>
								{progressImportMessage}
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
										class="min-h-11 bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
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
										class="min-h-11 border-neutral-300 px-3 py-1.5 text-sm hover:bg-transparent hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-transparent dark:hover:bg-transparent"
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
										class="min-h-11 bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:bg-red-700 dark:text-white dark:hover:bg-red-700"
									>
										Yes, reset progress
									</Button>
									<Button
										type="button"
										variant="outline"
										onclick={() =>
											(progressResetConfirm = false)}
										class="min-h-11 border-red-300 px-3 py-1.5 text-sm hover:bg-transparent hover:text-inherit focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:border-red-800 dark:bg-transparent dark:hover:bg-transparent"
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
								class="mt-2 min-h-11 border-red-700 px-4 py-2 text-red-800 hover:bg-transparent hover:text-red-800 focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:text-red-300 dark:hover:bg-transparent dark:hover:text-red-300"
							>
								Reset progress
							</Button>
						{/if}
					</div>
				</section>
				<section
					id="import-curriculum"
					aria-labelledby="import-heading"
					class="mt-8 scroll-mt-24"
				>
					<Collapsible.Root
						class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2"
					>
						<h3 id="import-heading" class="text-lg font-semibold">
							Import a curriculum pack
						</h3>
						<Collapsible.Trigger
							class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
						>
							How import works<ChevronDownIcon
								class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180"
								aria-hidden="true"
							/>
						</Collapsible.Trigger>
						<Collapsible.Content class="basis-full w-full">
							<div
								class="mt-1 max-w-2xl space-y-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
							>
								<p>
									Pick a pack file, lesson files, or a folder.
									Files are checked in this browser first. The
									companion then writes them to <code
										class="font-mono"
									>
										./content
									</code> on this computer. Nothing goes to a Stepwise
									server. Importing the same path again replaces
									that file. A new lesson file needs its updated
									module file too.
								</p>
								<p>
									Run the companion from the folder with your
									content folder, or set <code
										class="font-mono"
									>
										STEPWISE_CONTENT_ROOT
									</code>
									to that folder. Limit: 1000 files, 1 MB
									each. New to this? Read
									<a
										href="/setup/build#build-with-ai"
										class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
									>
										build lessons with AI
									</a> on the setup page.
								</p>
								<p>
									You can also pick a module for a new lesson,
									or choose Add new module when pasting a
									module with lessons.
								</p>
							</div>
						</Collapsible.Content>
					</Collapsible.Root>
					<Tabs.Root bind:value={importTab} class="mt-3">
						<Tabs.List
							class="h-auto w-full group-data-horizontal/tabs:h-auto"
						>
							<Tabs.Trigger
								value="paste"
								class="h-auto min-h-11 flex-1"
							>
								Paste JSON
							</Tabs.Trigger>
							<Tabs.Trigger
								value="files"
								class="h-auto min-h-11 flex-1"
							>
								Files or folder
							</Tabs.Trigger>
						</Tabs.List>
						<Tabs.Content value="paste" class="mt-3">
							<div class="grid gap-3 sm:grid-cols-2">
								<div>
									<Label
										for="paste-track"
										class="leading-5 font-medium"
									>
										Track for single lesson or module paste
									</Label>
									<Select.Root
										type="single"
										bind:value={pasteTrackId}
										items={pasteTrackItems}
										onValueChange={() => {
											pasteModuleId = "";
										}}
									>
										<Select.Trigger
											id="paste-track"
											aria-label="Track for single lesson or module paste"
											class="mt-1 min-h-11 w-full border-neutral-300 bg-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
										>
											<Select.Value
												placeholder="Auto (only track)"
											/>
										</Select.Trigger>
										<Select.Content>
											<Select.Item
												value=""
												label="Auto (only track)"
											>
												Auto (only track)
											</Select.Item>
											{#each data.tracks as track (track.id)}<Select.Item
													value={track.id}
													label={track.title}
												>
													{track.title}
												</Select.Item>{/each}
										</Select.Content>
									</Select.Root>
								</div>
								<div>
									<Label
										for="paste-module"
										class="leading-5 font-medium"
									>
										Module for single lesson or module paste
									</Label>
									<Select.Root
										type="single"
										bind:value={pasteModuleId}
										items={pasteModuleItems}
									>
										<Select.Trigger
											id="paste-module"
											aria-label="Module for single lesson or module paste"
											class="mt-1 min-h-11 w-full border-neutral-300 bg-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
										>
											<Select.Value
												placeholder="Auto (from concept or existing id)"
											/>
										</Select.Trigger>
										<Select.Content>
											<Select.Item
												value=""
												label="Auto (from concept or existing id)"
											>
												Auto (from concept or existing
												id)
											</Select.Item>
											{#if pasteTrackId}
												{#each data.modulesByTrack[pasteTrackId] ?? [] as mod (mod.id)}<Select.Item
														value={`${pasteTrackId}/${mod.id}`}
														label={mod.title}
													>
														{mod.title}
													</Select.Item>{/each}
											{:else}
												{#each data.tracks as track (track.id)}<Select.Group>
														<Select.GroupHeading>
															{track.title}
														</Select.GroupHeading>{#each data.modulesByTrack[track.id] ?? [] as mod (mod.id)}<Select.Item
																value={`${track.id}/${mod.id}`}
																label={mod.title}
															>
																{mod.title}
															</Select.Item>{/each}
													</Select.Group>{/each}
											{/if}
											<Select.Item
												value="__new__"
												label="Add new module…"
											>
												Add new module…
											</Select.Item>
										</Select.Content>
									</Select.Root>
								</div>
							</div>
							<Label
								for="paste-pack"
								class="mt-3 leading-5 font-medium"
							>
								Paste a pack file
							</Label>
							<Textarea
								id="paste-pack"
								bind:value={pasteText}
								rows={4}
								aria-label="Paste a pack file"
								placeholder="Paste stepwise-pack JSON here"
								class="field-sizing-fixed mt-1 border-neutral-300 bg-white p-2 font-mono text-xs whitespace-pre-wrap focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100 md:text-xs"
							/>
							<div class="mt-2 flex flex-wrap items-center gap-3">
								<p
									class="min-w-0 flex-1 text-xs text-neutral-500 dark:text-neutral-400"
								>
									Paste a full pack, one lesson, or one
									module. Draft saves in this browser
									automatically.
								</p>
								<Button
									type="button"
									variant="default"
									onclick={parsePastedPack}
									class="min-h-11 bg-neutral-900 px-4 py-2 font-medium text-white hover:bg-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-100"
								>
									Parse pasted pack
								</Button>
							</div>
							{#if pasteError}<p
									class="mt-2 rounded-xl bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
									role="alert"
								>
									{pasteError}
								</p>{/if}
						</Tabs.Content>
						<Tabs.Content value="files" class="mt-3">
							<div class="flex flex-wrap gap-2">
								<label
									class="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-neutral-300 px-4 py-2 focus-within:ring-2 focus-within:ring-emerald-700 dark:border-input"
								>
									Choose lesson files
									<input
										type="file"
										accept=".json,.md"
										multiple
										class="sr-only"
										onchange={(e) =>
											void stageFiles(
												(
													e.currentTarget as HTMLInputElement
												).files,
											)}
									/>
								</label>
								<label
									class="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-neutral-300 px-4 py-2 focus-within:ring-2 focus-within:ring-emerald-700 dark:border-input"
								>
									Choose a folder
									<input
										type="file"
										accept=".json,.md"
										multiple
										use:folderAttr
										class="sr-only"
										onchange={(e) =>
											void stageFiles(
												(
													e.currentTarget as HTMLInputElement
												).files,
											)}
									/>
								</label>
								{#if staged.length > 0}
									<Button
										type="button"
										variant="outline"
										onclick={() => {
											staged = [];
											importResult = null;
											importError = "";
										}}
										class="min-h-11 border-neutral-300 px-4 py-2 hover:bg-transparent hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-transparent dark:hover:bg-transparent"
									>
										Clear list
									</Button>
								{/if}
							</div>
							<p
								class="mt-2 text-xs text-neutral-500 dark:text-neutral-400"
							>
								Folder choice works in Chromium browsers.
								Elsewhere, pick the JSON files and keep paths
								like go/modules/01-basics/lessons/01-hello.json.
							</p>
						</Tabs.Content>
					</Tabs.Root>
					<p class="sr-only" aria-live="polite">
						{staged.length > 0
							? okCount +
								" of " +
								staged.length +
								" files ready to import."
							: ""}
					</p>
					{#if staged.length > 0}
						<p
							class="mt-3 text-xs text-neutral-500 dark:text-neutral-400"
						>
							Staged files are not kept after reload. Import or
							remove them before leaving this page.
						</p>
						<ul
							aria-label="Files ready to import"
							class="mt-3 flex flex-col gap-2"
						>
							{#each staged as file (file.rawPath + "|" + file.path)}
								<li
									class="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-white p-3 text-sm dark:border-pine-800 dark:bg-pine-900"
								>
									{#if file.ok}
										<span
											class="rounded-md bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white"
										>
											Ready
										</span>
									{:else}
										<span
											class="rounded-md bg-red-700 px-2 py-0.5 text-xs font-bold text-white"
										>
											Rejected
										</span>
									{/if}
									<span class="font-mono text-xs break-all">
										{file.path}
									</span>
									{#if !file.ok}<span
											class="w-full text-xs text-red-800 dark:text-red-300"
										>
											{file.reason}
										</span>{/if}
								</li>
							{/each}
						</ul>
						<div class="mt-3 flex flex-wrap items-center gap-3">
							<Button
								type="button"
								variant="default"
								disabled={okCount === 0 || importing}
								onclick={() => void doImport()}
								class="min-h-11 bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
							>
								{importing
									? "Importing…"
									: "Import " + okCount + " files"}
							</Button>
							<p
								class="text-sm text-neutral-600 dark:text-neutral-400"
							>
								Files above marked Ready are checked in this
								browser. The companion checks paths again before
								writing.
							</p>
						</div>
						<div class="mt-3">
							<Button
								type="button"
								variant="outline"
								onclick={downloadStagedZip}
								class="min-h-11 border-neutral-300 bg-white px-4 py-2 font-medium text-neutral-900 hover:bg-white hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100 dark:hover:bg-pine-800"
							>
								Download expanded files (.zip)
							</Button>
							<p
								class="mt-1 text-sm text-neutral-600 dark:text-neutral-400"
							>
								Unzip into your Stepwise copy's content folder,
								then run <code class="font-mono">
									bun run content:check
								</code>.
							</p>
						</div>
					{/if}
					{#if importError}
						<p
							class="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
							role="alert"
						>
							{importError}
						</p>
					{/if}

					{#if importResult}
						<div
							class="mt-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950"
							aria-live="polite"
						>
							{#if importResult.targetDir}
								<p
									class="text-sm text-emerald-950 dark:text-emerald-100"
								>
									Wrote {importResult.written.length} files to
									<span class="font-mono break-all">
										{importResult.targetDir}
									</span>
								</p>
							{/if}
							{#if importResult.written.length > 0}
								<p
									class="text-sm font-medium text-emerald-950 dark:text-emerald-100"
								>
									Written locally:
								</p>
								<ul
									class="mt-1 list-disc pl-5 font-mono text-xs text-emerald-950 dark:text-emerald-100"
								>
									{#each importResult.written as path (path)}<li>
											{path}
										</li>{/each}
								</ul>
							{:else}
								<p
									class="text-sm text-emerald-950 dark:text-emerald-100"
								>
									No files were written.
								</p>
							{/if}
							{#if importResult.rejected.length > 0}
								<p
									class="mt-3 text-sm font-medium text-red-900 dark:text-red-100"
								>
									Rejected by the companion:
								</p>
								<ul
									class="mt-1 list-disc pl-5 text-xs text-red-900 dark:text-red-100"
								>
									{#each importResult.rejected as item (item.path)}<li>
											<span class="font-mono">
												{item.path}
											</span>: {item.reason}
										</li>{/each}
								</ul>
							{/if}
							<p
								class="mt-3 text-sm text-emerald-950 dark:text-emerald-100"
							>
								Reload the app to see new lessons served
								locally; if you built the site statically,
								rebuild it.
							</p>
						</div>
					{/if}

					<details
						class="group mt-4 rounded-xl border border-neutral-200 p-4 dark:border-pine-800"
						open={companionDown || undefined}
					>
						<summary
							class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-neutral-300 px-4 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
						>
							No companion? Import by hand <ChevronRightIcon
								class="size-4 shrink-0 transition-transform group-open:rotate-90"
								aria-hidden="true"
							/>
						</summary>
						<p
							class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
						>
							This path needs a Stepwise clone served locally.
							Copy the files into that clone's <code
								class="font-mono"
							>
								./content
							</code>
							folder (see the
							<a
								href="/setup/run#clone"
								class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
							>
								setup clone section
							</a>), then reload that local copy.
						</p>
						<ol
							class="mt-2 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
						>
							<li>
								Copy each JSON file into the matching path under <code
									class="font-mono"
								>
									./content
								</code>
								in the repo folder (for example
								<code class="font-mono">
									content/go/modules/01-basics/lessons/01-hello.json
								</code>).
							</li>
							<li>
								Run <code class="font-mono">
									bun run content:check
								</code> in the repo folder and fix anything it reports.
							</li>
							<li>
								Restart the dev server (<code class="font-mono">
									bun run dev
								</code>), then reload this page.
							</li>
						</ol>
					</details>
				</section>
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
									class="min-h-11 min-w-11 shrink-0 border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-900 hover:bg-white hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100 dark:hover:bg-pine-800"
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
							class="min-h-11 bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
						>
							Save
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled={aiTesting}
							onclick={() => void testAiConnection()}
							class="min-h-11 border-neutral-300 bg-white px-4 py-2 font-medium text-neutral-900 hover:bg-white hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 dark:border-input dark:bg-pine-800 dark:text-neutral-100 dark:hover:bg-pine-800"
						>
							{aiTesting
								? "Testing connection..."
								: "Test connection"}
						</Button>
						<Button
							type="button"
							variant="outline"
							onclick={clearAiSettings}
							class="min-h-11 border-neutral-300 px-4 py-2 hover:bg-transparent hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-transparent dark:hover:bg-transparent"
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
					{#if aiStatus}<p
							class="mt-3 text-sm text-emerald-900 dark:text-emerald-100"
							role="status"
						>
							{aiStatus}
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
									? 'bg-neutral-900 text-white hover:bg-neutral-900 hover:text-white dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-100'
									: 'hover:bg-transparent hover:text-emerald-700'}"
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
</main>

<script lang="ts">
	import { onMount } from 'svelte';
	import RunnerStatus from '../../lib/components/RunnerStatus.svelte';
	import SavingStatus from '../../lib/components/SavingStatus.svelte';
	import CompanionPairing from '../../lib/components/player/CompanionPairing.svelte';
	import { activityByLesson, pickContinueLesson, recentFinishedLessons, reviewDueLessons } from '../../lib/progress/logic';
	import { clearProgress, loadProgress, putReducedMotion, replaceProgress } from '../../lib/progress/store';
	import { downloadProgressExport, parseProgress, progressCounts } from '../../lib/progress/exportImport';
	import type { AnswerRecord, FinishedRecord, ProgressExport, ReducedMotion } from '../../lib/progress/exportImport';
	import { lessonSchema, moduleSchema, trackSchema, v } from '../../lib/content/schema';
	import { isPackJson, parsePack, parseSingleLessonPaste, parseSingleModulePaste, type PasteCatalog, type PasteSelectedModule } from '../../lib/content/pack';
	import { createZipBlob } from '../../lib/content/zip';
	import { companionBaseUrl, getCompanionToken } from '../../lib/runner/clientRun';
	import { companionStatus, companionStatusDotClass, companionStatusPhrase, ensureCompanionStatusPolling, refreshCompanionStatus } from '../../lib/runner/companionStatus.svelte';
	import { clearAiConfig, loadAiConfig, loadAiKey, mergeLoadedAiField, saveAiConfig, saveAiKey, testConnection, validateBaseUrl } from '../../lib/ai/explain';
	import { toast } from 'svelte-sonner';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let mounted = $state(false);
	let tokenSaved = $state(false);
	let companionChecking = $state(false);

	// Retry check re-runs the same health and token check the status dot uses;
	// the toast tells the user it finished and what the result was.
	async function retryCompanionCheck() {
		if (companionChecking) return;
		companionChecking = true;
		const loadingId = toast.loading('Checking companion...');
		try {
			const status = await refreshCompanionStatus();
			toast.dismiss(loadingId);
			switch (status.kind) {
				case 'ok':
					toast.success('Companion connected.');
					break;
				case 'no-token':
					toast.error('No companion token saved yet. Pair below first.');
					break;
				case 'unreachable':
					toast.error('Companion not reachable. Is it running on this computer?');
					break;
				case 'origin-not-allowed':
					toast.error('Companion refused this page origin. Add it in companion.json and restart.');
					break;
				case 'token-rejected':
					toast.error('Companion rejected the saved token. Paste the token from its terminal again.');
					break;
				case 'outdated':
					toast.warning('Companion is an older build. Reinstall it with the guide command.');
					break;
				default:
					toast.message('Companion status is still unknown.');
			}
		} catch {
			toast.dismiss(loadingId);
			toast.error('Companion check failed. Try again.');
		} finally {
			companionChecking = false;
		}
	}
	let finishedRecords = $state<FinishedRecord[]>([]);
	let answerRecords = $state<AnswerRecord[]>([]);
	let storageError = $state('');
	// Progress file import/reset, moved from the landing Settings section.
	// Prefixed state: plain importError already belongs to curriculum import below.
	let progressImportPending = $state<ProgressExport | null>(null);
	let progressImportError = $state('');
	let progressImportMessage = $state('');
	let progressResetConfirm = $state(false);
	let reducedMotion = $state<ReducedMotion>('system');
	const motionOptions: Array<{ value: ReducedMotion; label: string }> = [
		{ value: 'system', label: 'System' },
		{ value: 'reduce', label: 'Reduce' },
		{ value: 'full', label: 'Full' }
	];
	let aiBaseUrl = $state('https://api.openai.com/v1');
	let aiModel = $state('');
	let aiKey = $state('');
	let aiInstructions = $state('');
	let aiError = $state('');
	let aiStatus = $state('');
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
	const DASHBOARD_PASTE_KEY = 'stepwise:dashboard-paste';
	let aiDirty = $state({ baseUrl: false, model: false, key: false, instructions: false });
	// After Clear, autosave stays suppressed until the next user edit so the
	// cleared defaults are not immediately written back to storage.
	let aiAutosaveSuppressed = $state(false);
	let aiAutosaveTimer: ReturnType<typeof setTimeout> | undefined;
	function markAiDirty(field: 'baseUrl' | 'model' | 'key' | 'instructions'): void {
		aiDirty[field] = true;
		aiAutosaveSuppressed = false;
	}

	const finishedKeys = $derived(new Set(finishedRecords.map((f) => f.id)));
	const activity = $derived(activityByLesson(finishedRecords, answerRecords));
	const continueLesson = $derived(
		mounted ? pickContinueLesson(data.catalogLessons, finishedKeys, activity) : undefined
	);
	// Spaced review queue: finished lessons older than 7 days, oldest first, max 10.
	// Deterministic: sorted by finishedAt, ties broken by lesson key. No randomness.
	const reviewDue = $derived(reviewDueLessons(finishedRecords, data.catalogLessons));
	const recentFinished = $derived(recentFinishedLessons(finishedRecords, data.catalogLessons, 8));

	function trackOf(trackId: string): string {
		return data.tracks.find((t) => t.id === trackId)?.title ?? trackId;
	}
	function conceptTitle(trackId: string, conceptId: string): string {
		return (
			data.catalogConcepts.find((c) => c.trackId === trackId && c.conceptId === conceptId)?.title ??
			conceptId
		);
	}
	function trackLessons(trackId: string) {
		return data.catalogLessons.filter((l) => l.trackId === trackId);
	}
	function trackFinishedCount(trackId: string): number {
		return trackLessons(trackId).filter((l) => finishedKeys.has(l.trackId + '/' + l.lessonId)).length;
	}
	function moduleFinishedCount(trackId: string, moduleId: string, lessonIds: string[]): number {
		return lessonIds.filter((id) => finishedKeys.has(trackId + '/' + id)).length;
	}
	function lessonHref(trackId: string, lessonId: string): string {
		return '/learn/' + trackId + '/' + lessonId;
	}
	function finishedDate(trackId: string, lessonId: string): string {
		const rec = finishedRecords.find((f) => f.id === trackId + '/' + lessonId);
		return rec ? rec.finishedAt.slice(0, 10) : '';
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
			saveAiConfig({ baseUrl: baseUrl.trim(), model: model.trim(), instructions });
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
		aiBaseUrl = mergeLoadedAiField(savedAi.baseUrl, aiBaseUrl, aiDirty.baseUrl);
		aiModel = mergeLoadedAiField(savedAi.model || undefined, aiModel, aiDirty.model);
		aiInstructions = mergeLoadedAiField(savedAi.instructions || undefined, aiInstructions, aiDirty.instructions);
		aiKey = mergeLoadedAiField(loadAiKey() || undefined, aiKey, aiDirty.key);
		aiLoaded = true;
		ensureCompanionStatusPolling();
		try {
			const progress = await loadProgress();
			finishedRecords = progress.finished;
			answerRecords = progress.answers;
			const motion = progress.settings.find((s) => s.id === 'reducedMotion')?.reducedMotion;
			if (motion) {
				reducedMotion = motion;
				document.documentElement.dataset.motion = motion;
			} else {
				reducedMotion = 'system';
				document.documentElement.dataset.motion = 'system';
			}
		} catch {
			storageError = 'Progress cannot be read in this browser (IndexedDB unavailable). Lessons still work.';
		}
		tokenSaved = !!getCompanionToken();
		mounted = true;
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
	let importError = $state('');
	let companionDown = $state(false);
	let importResult = $state<ImportResult | null>(null);
	let pasteText = $state((() => {
		try {
			return typeof localStorage === 'undefined' ? '' : (localStorage.getItem(DASHBOARD_PASTE_KEY) ?? '');
		} catch {
			return '';
		}
	})());
	// Debounced autosave of the paste box only. Staged files are deliberately
	// NOT persisted: their contents can exceed storage limits.
	$effect(() => {
		const text = pasteText;
		if (!pasteLoaded) return;
		const timer = setTimeout(() => {
			try {
				if (text.length > 0) localStorage.setItem(DASHBOARD_PASTE_KEY, text);
				else localStorage.removeItem(DASHBOARD_PASTE_KEY);
			} catch {
				// Storage unavailable: the paste simply does not persist.
			}
		}, 400);
		return () => clearTimeout(timer);
	});
	let pasteError = $state('');
	let pasteTrackId = $state('');
	let pasteModuleId = $state('');

	function normalizePath(raw: string): string {
		return raw
			.replace(/\\/g, '/')
			.replace(/^\.\//, '')
			.replace(/^content\//, '');
	}

	function validateStaged(rawPath: string, text: string): StagedFile {
		const path = normalizePath(rawPath);
		const base: StagedFile = { rawPath, path, text, ok: true, reason: '' };
		if (text.length > 1024 * 1024) {
			return { ...base, ok: false, reason: 'File is over 1 MB.' };
		}
		if (!CURRICULUM_PATH.test(path)) {
			return {
				...base,
				ok: false,
				reason:
					'Path must look like <track>/track.json, <track>/README.md, <track>/modules/<module>/module.json, or <track>/modules/<module>/lessons/<lesson>.json.'
			};
		}
		if (path.endsWith('/README.md')) {
			return base;
		}
		let parsed: unknown;
		try {
			parsed = JSON.parse(text);
		} catch (err) {
			return { ...base, ok: false, reason: 'Not valid JSON: ' + (err instanceof Error ? err.message : String(err)) };
		}
		const schema = path.endsWith('/track.json')
			? trackSchema
			: path.endsWith('/module.json')
				? moduleSchema
				: lessonSchema;
		const result = v.safeParse(schema, parsed);
		if (!result.success) {
			const issue = result.issues[0];
			const at = issue?.path?.map((p) => String(p.key)).join('.') || '(root)';
			return { ...base, ok: false, reason: 'Schema: ' + at + ' ' + (issue?.message ?? 'wrong shape') };
		}
		return base;
	}

	async function stageFiles(list: FileList | File[] | null): Promise<void> {
		if (!list || list.length === 0) return;
		importResult = null;
		importError = '';
		companionDown = false;
		const next: StagedFile[] = [];
		for (const file of Array.from(list)) {
			const rel = file.webkitRelativePath && file.webkitRelativePath.length > 0 ? file.webkitRelativePath : file.name;
			if (staged.length + next.length >= 1000) {
				next.push({
					rawPath: rel,
					path: normalizePath(rel),
					text: '',
					ok: false,
					reason: 'Batch limit is 1000 files; this file was not staged.'
				});
				continue;
			}
			const text = await file.text();
			if (isPackJson(text)) {
				const parsed = parsePack(text);
				if (!parsed.ok) {
					next.push({ rawPath: rel, path: normalizePath(rel), text, ok: false, reason: parsed.error });
					continue;
				}
				for (const expanded of parsed.files) {
					if (staged.length + next.length >= 1000) {
						next.push({
							rawPath: rel,
							path: expanded.path,
							text: '',
							ok: false,
							reason: 'Batch limit is 1000 files; this file was not staged.'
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
		node.setAttribute('webkitdirectory', '');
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
			pasteError = 'Paste pack JSON first.';
			return;
		}
		if (!isPackJson(text)) {
			const pasteCatalog: PasteCatalog = {
				lessons: data.catalogLessons,
				modules: Object.entries(data.modulesByTrack).flatMap(([trackId, mods]) =>
					mods.map((m) => ({
						trackId,
						moduleId: m.id,
						conceptIds: m.concepts.map((c) => c.id),
						lessonIds: m.lessons,
						module: m
					}))
				),
				tracks: data.tracks.map((t) => ({ trackId: t.id, moduleIds: t.modules, trackFile: t }))
			};
			const selectedParts = pasteModuleId ? pasteModuleId.split('/') : [];
			const selectedModule: PasteSelectedModule =
				pasteModuleId === '__new__'
					? 'new-module'
					: selectedParts.length === 2
						? { trackId: selectedParts[0] ?? '', moduleId: selectedParts[1] ?? '' }
						: null;
			let peek: unknown;
			try {
				peek = JSON.parse(text);
			} catch {
				// Let the lesson resolver produce the canonical not-JSON error.
				const resolved = parseSingleLessonPaste(text, pasteCatalog, pasteTrackId || null, selectedModule);
				pasteError = resolved.ok ? 'That does not look like a pack, one lesson, or one module. Paste stepwise-pack JSON, one lesson JSON, or one module.json.' : resolved.error;
				return;
			}
			const record =
				typeof peek === 'object' && peek !== null && !Array.isArray(peek)
					? (peek as Record<string, unknown>)
					: null;
			const resolved =
				record && Array.isArray(record.steps)
					? parseSingleLessonPaste(text, pasteCatalog, pasteTrackId || null, selectedModule)
					: record && Array.isArray(record.concepts) && Array.isArray(record.lessons)
						? parseSingleModulePaste(text, pasteCatalog, pasteTrackId || null, selectedModule)
						: null;
			if (!resolved) {
				pasteError =
					'That does not look like a pack, one lesson, or one module. Paste stepwise-pack JSON, one lesson JSON, or one module.json.';
				return;
			}
			if (!resolved.ok) {
				pasteError = resolved.error;
				return;
			}
			pasteError = '';
			importResult = null;
			importError = '';
			companionDown = false;
			const next: StagedFile[] = [];
			for (const f of resolved.files) {
				if (staged.length + next.length >= 1000) {
					next.push({
						rawPath: 'pasted pack',
						path: f.path,
						text: '',
						ok: false,
						reason: 'Batch limit is 1000 files; this file was not staged.'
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
		pasteError = '';
		importResult = null;
		importError = '';
		companionDown = false;
		const next: StagedFile[] = [];
		for (const expanded of parsed.files) {
			if (staged.length + next.length >= 1000) {
				next.push({
					rawPath: 'pasted pack',
					path: expanded.path,
					text: '',
					ok: false,
					reason: 'Batch limit is 1000 files; this file was not staged.'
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
		for (const f of staged.filter((file) => file.ok)) files[f.path] = f.text;
		const blob = createZipBlob(files);
		const url = URL.createObjectURL(blob);
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = 'stepwise-pack-files.zip';
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		URL.revokeObjectURL(url);
	}

	async function doImport(): Promise<void> {
		const ready = staged.filter((f) => f.ok);
		if (ready.length === 0) return;
		importError = '';
		importResult = null;
		companionDown = false;
		const token = getCompanionToken();
		if (!token) {
			companionDown = true;
			importError =
				'No companion token is saved in this browser yet. Pair the companion first in any lesson Companion section (see the guide companion section), or copy the files by hand using the steps below.';
			return;
		}
		const files: Record<string, string> = {};
		for (const f of ready) files[f.path] = f.text;
		importing = true;
		try {
			const response = await fetch(companionBaseUrl() + '/import-curriculum', {
				method: 'POST',
				headers: { 'content-type': 'application/json', 'x-stepwise-token': token },
				body: JSON.stringify({ files })
			});
			if (!response.ok) {
				let message = 'Companion answered status ' + response.status + '.';
				try {
					const body = (await response.json()) as { message?: string; error?: string; origin?: string; configPath?: string };
					if (body.message) message = body.message;
					if (body.error === 'origin-not-allowed' || message.includes('not in allowedOrigins')) {
						let origin = typeof body.origin === 'string' ? body.origin : '';
						let configPath = typeof body.configPath === 'string' ? body.configPath : '';
						if (!origin || !configPath) {
							const match = message.match(/^Origin (.+?) is not in allowedOrigins in (.+)$/);
							if (match) {
								origin = origin || match[1];
								configPath = configPath || match[2];
							}
						}
						message +=
							' Add "' +
							(origin || '(unknown origin)') +
							'" to allowedOrigins in ' +
							(configPath || 'the companion config file') +
							', save the config, and restart the companion.';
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
				'The companion did not answer at ' +
					companionBaseUrl() +
					'. Start it with stepwise-companion (curl install), bun stepwise-companion.mjs (downloaded file), or bun run companion (repo clone), or copy the files by hand using the steps below.';
		} finally {
			importing = false;
		}
	}

	function saveAiSettings(): void {
		aiError = '';
		aiStatus = '';
		let normalized: string;
		try {
			normalized = validateBaseUrl(aiBaseUrl);
		} catch (err) {
			aiError = err instanceof Error ? err.message : 'Enter a full address like https://api.openai.com/v1';
			return;
		}
		aiBaseUrl = normalized;
		const configSaved = saveAiConfig({ baseUrl: normalized, model: aiModel.trim(), instructions: aiInstructions });
		const keySaved = saveAiKey(aiKey.trim());
		if (configSaved && keySaved) {
			aiStatus = 'Saved in this browser only.';
			toast.success('Saved in this browser only.');
		} else {
			aiError = 'Could not save in this browser. Storage may be unavailable.';
			toast.error('Could not save in this browser. Storage may be unavailable.');
		}
	}

	async function testAiConnection(): Promise<void> {
		aiError = '';
		aiStatus = '';
		let normalized: string;
		try {
			normalized = validateBaseUrl(aiBaseUrl);
		} catch (err) {
			aiError = err instanceof Error ? err.message : 'Enter a full address like https://api.openai.com/v1';
			return;
		}
		aiTesting = true;
		const loadingId = toast.loading('Testing connection...');
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), 60000);
		try {
			await testConnection({
				config: { baseUrl: normalized, model: aiModel.trim(), instructions: aiInstructions },
				key: aiKey.trim(),
				signal: controller.signal
			});
			aiStatus = 'Connected. Your AI replied.';
			toast.dismiss(loadingId);
			toast.success('Connected. Your AI replied.');
		} catch (err) {
			if (err instanceof Error && err.name === 'AbortError') {
				aiError = 'The connection test timed out after 60 seconds. Try again.';
			} else {
				aiError = err instanceof Error ? err.message : 'Connection failed. Check the address, model, and key, then try again.';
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
		aiBaseUrl = 'https://api.openai.com/v1';
		aiModel = '';
		aiKey = '';
		aiInstructions = '';
		aiError = '';
		aiStatus = '';
		if (removed) {
			aiStatus = 'Saved key and settings removed from this browser.';
			toast.success('Saved key and settings removed from this browser.');
		} else {
			aiError = 'Could not remove the saved key and settings from this browser. Storage may be unavailable.';
			toast.error('Could not remove the saved key and settings from this browser. Storage may be unavailable.');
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
		const motion = progress.settings.find((s) => s.id === 'reducedMotion')?.reducedMotion;
		if (motion) {
			reducedMotion = motion;
			document.documentElement.dataset.motion = motion;
		} else {
			reducedMotion = 'system';
			// Import without a motion setting (or none saved yet): fall back to
			// the system default in this session too, matching the import copy.
			document.documentElement.dataset.motion = 'system';
		}
	}

	async function handleImportFile(event: Event): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		progressImportMessage = '';
		if (!file) return;
		if (file.size > 2_000_000) {
			progressImportPending = null;
			progressImportError = 'That file is too large to be a Stepwise progress export.';
			input.value = '';
			return;
		}
		const text = await file.text();
		input.value = '';
		try {
			progressImportPending = parseProgress(text);
			progressImportError = '';
		} catch (err) {
			progressImportPending = null;
			progressImportError = err instanceof Error ? err.message : String(err);
		}
	}

	async function confirmImport(): Promise<void> {
		if (!progressImportPending) return;
		const counts = progressCounts(progressImportPending);
		try {
			// progressImportPending is $state: IndexedDB cannot clone reactive
			// proxies, so save a plain snapshot (svelte-idb put throws otherwise).
			await replaceProgress($state.snapshot(progressImportPending));
		} catch (err) {
			progressImportError = err instanceof Error ? err.message : String(err);
			return;
		}
		progressImportPending = null;
		progressImportMessage =
			counts.finished + ' finished-lesson records, ' + counts.answers + ' answers imported from the file.';
		try {
			await refreshProgressAfterImport();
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
	<title>Your dashboard: Stepwise progress and curriculum import</title>
	<meta
		name="description"
		content="Your Stepwise progress on this machine: continue where you left off, track progress per language, check runners, and import a generated curriculum pack locally."
	/>
</svelte:head>

<main class="mx-auto w-full max-w-6xl px-4 py-10">
	<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Your dashboard</p>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Your progress, on this machine</h1>
	<p class="mt-3 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400">
		Everything here runs locally. Progress stays in this browser, and lesson code runs only through the companion or the local app server on this machine; nothing is sent to a Stepwise server.
	</p>
	<SavingStatus />
	<section id="your-data" aria-labelledby="your-data-heading" class="mt-8 scroll-mt-24">
		<h2 id="your-data-heading" class="text-2xl font-semibold">Your data</h2>
		<div class="mt-4">
			<button type="button" onclick={() => void downloadProgressExport()} class="inline-flex min-h-11 items-center rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900">Export progress</button>
			<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Keep a copy. Clearing browser data deletes progress on this device.</p>
		</div>

		<div class="mt-6 border-t border-neutral-200 pt-8 dark:border-pine-800">
			<h3 class="font-medium">Progress file</h3>
			<div class="mt-2 flex flex-wrap gap-2">
				<label class="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-neutral-300 px-4 py-2 focus-within:ring-2 focus-within:ring-emerald-700 dark:border-pine-800">
					Import progress
					<input type="file" accept=".json,application/json" class="sr-only" onchange={(e) => void handleImportFile(e)} />
				</label>
			</div>
			{#if progressImportError}
				<p class="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100" role="alert">{progressImportError} Your current progress is untouched.</p>
			{/if}
			{#if progressImportMessage}
				<p class="mt-3 text-sm text-emerald-800 dark:text-emerald-300" aria-live="polite">{progressImportMessage}</p>
			{/if}
			<p class="sr-only" aria-live="polite">{progressImportPending ? 'Import ready: ' + progressCounts(progressImportPending).finished + ' finished-lesson records, ' + progressCounts(progressImportPending).answers + ' answers in the file. Confirm to replace current progress.' : ''}</p>
			{#if progressImportPending}
				{@const counts = progressCounts(progressImportPending)}
				<div class="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950">
					<p class="text-sm text-amber-950 dark:text-amber-100">Import {counts.finished} finished-lesson records and {counts.answers} answers from the file? This replaces your current progress.</p>
					<p class="mt-1 text-sm text-amber-950 dark:text-amber-100">Import also resets your demo pick and lesson positions. They are not part of the progress file.</p>
					<p class="mt-1 text-sm text-amber-950 dark:text-amber-100">Your theme choice and companion token and port survive import. The motion setting in the file replaces your current motion setting, or it resets to the system default when the file has none.</p>
					<div class="mt-2 flex flex-wrap gap-2">
						<button type="button" onclick={() => void confirmImport()} class="inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">Confirm import</button>
						<button type="button" onclick={() => (progressImportPending = null)} class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Cancel</button>
					</div>
				</div>
			{/if}
		</div>

		<div class="mt-10 border-t border-neutral-200 pt-8 dark:border-pine-800">
			<h3 class="font-medium">Reset</h3>
			{#if progressResetConfirm}
				<div class="mt-2 rounded-lg border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950">
					<p class="text-sm text-red-900 dark:bg-red-950 dark:text-red-100">Delete all finished lessons, answers, and settings saved in this browser, including your motion setting, demo pick, and lesson positions?</p>
					<p class="mt-1 text-sm text-red-900 dark:bg-red-950 dark:text-red-100">Your theme choice and companion token and port, saved outside progress storage, survive reset.</p>
					<div class="mt-2 flex flex-wrap gap-2">
						<button type="button" onclick={() => void confirmReset()} class="inline-flex min-h-11 items-center rounded-lg bg-red-700 px-3 py-1.5 text-sm font-medium text-white focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none">Yes, reset progress</button>
						<button type="button" onclick={() => (progressResetConfirm = false)} class="inline-flex min-h-11 items-center rounded-lg border border-red-300 px-3 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:border-red-800">Cancel</button>
					</div>
				</div>
			{:else}
				<button type="button" onclick={() => (progressResetConfirm = true)} class="mt-2 inline-flex min-h-11 items-center rounded-lg border border-red-700 px-4 py-2 text-red-800 focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:text-red-300">Reset progress</button>
			{/if}
		</div>
	</section>

	{#if storageError}
		<p class="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100" role="alert">{storageError}</p>
	{/if}

	{#if mounted && finishedRecords.length === 0 && answerRecords.length === 0}
		<section aria-labelledby="first-run-heading" class="mt-8 rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
			<div class="rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
				<h2 id="first-run-heading" class="text-xl font-semibold">Start with one lesson</h2>
				<p class="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
					Nothing finished yet. Pick a language and read one lesson; progress saves in this browser.
				</p>
				<div class="mt-4 flex flex-wrap gap-3">
					<a href="/#curriculum" class="inline-flex min-h-11 items-center rounded-full bg-neutral-900 px-6 py-3 font-medium text-white shadow-sm hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200">Pick a language</a>
				</div>
				<ul class="mt-5 divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-pine-800 dark:border-pine-800">
					<li>
						<a href="/guide#setup-code" class="flex min-h-11 flex-wrap items-center gap-x-2 py-2 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">
							<span class="font-medium text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 dark:text-emerald-300">Run code on your machine</span>
							<span class="text-neutral-500 dark:text-neutral-400">Optional. Reading works without it.</span>
						</a>
					</li>
					<li>
						<a href="/#build-ai" class="flex min-h-11 flex-wrap items-center gap-x-2 py-2 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">
							<span class="font-medium text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 dark:text-emerald-300">Build a lesson with AI</span>
						</a>
					</li>
					<li>
						<a href="/guide#start" class="flex min-h-11 flex-wrap items-center gap-x-2 py-2 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">
							<span class="font-medium text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 dark:text-emerald-300">See how the site works</span>
						</a>
					</li>
				</ul>
			</div>
		</section>
	{:else if mounted && continueLesson}
		<section aria-labelledby="continue-heading" class="mt-8">
			<h2 id="continue-heading" class="sr-only">Continue</h2>
			<a href={lessonHref(continueLesson.trackId, continueLesson.lessonId)} class="block rounded-3xl border-2 border-emerald-700 bg-emerald-50 p-2 shadow-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-emerald-950">
				<span class="block rounded-2xl p-4">
					<span class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Continue</span>
					<span class="mt-1 block text-xl font-semibold">{continueLesson.title}</span>
					<span class="mt-1 block text-sm text-neutral-600 dark:text-neutral-400">{trackOf(continueLesson.trackId)} · {conceptTitle(continueLesson.trackId, continueLesson.conceptId)} · about {continueLesson.minutes} minutes</span>
				</span>
			</a>
		</section>
	{/if}

	{#if mounted}
		<section aria-labelledby="review-heading" class="mt-12">
			<h2 id="review-heading" class="text-2xl font-semibold">Review due</h2>
			<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Lessons finished over 7 days ago, oldest first, up to 10.</p>
			{#if reviewDue.length === 0}
				<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">Nothing due for review today. Lessons finished over 7 days ago appear here, oldest first, up to 10.</p>
			{:else}
				<ul class="mt-4 flex flex-col gap-1">
					{#each reviewDue as lesson (lesson.trackId + '/' + lesson.lessonId)}
						<li>
							<a href={lessonHref(lesson.trackId, lesson.lessonId) + '?review=1'} class="inline-flex min-h-11 flex-wrap items-center gap-1 text-sm text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">
								<span class="font-medium">{lesson.title}</span>
								<span class="text-neutral-500 dark:text-neutral-400">({conceptTitle(lesson.trackId, lesson.conceptId)} · {trackOf(lesson.trackId)})</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}

	<section aria-labelledby="tracks-progress-heading" class="mt-12">
		<h2 id="tracks-progress-heading" class="text-2xl font-semibold">Progress by track</h2>
		<div class="mt-6 flex flex-col gap-6">
			{#each data.tracks as track (track.id)}
				{@const total = trackLessons(track.id).length}
				{@const done = mounted ? trackFinishedCount(track.id) : 0}
				{@const pct = total > 0 ? Math.round((done / total) * 100) : 0}
				<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
						<div class="flex flex-wrap items-baseline justify-between gap-2">
							<h3 class="text-lg font-semibold"><a href={'/' + track.id} class="inline-flex min-h-11 items-center rounded-lg underline decoration-emerald-700/40 underline-offset-4 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none hover:underline">{track.title}</a></h3>
							<p class="text-sm text-neutral-600 dark:text-neutral-400">{#if mounted}{done} of {total} lessons finished · {pct}%{:else}Loading progress…{/if}</p>
						</div>
						<div class="mt-3 h-3 overflow-hidden rounded-full bg-neutral-200 dark:bg-pine-800" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={track.title + ' progress, ' + pct + ' percent'}>
							<div class="h-full rounded-full bg-emerald-600" style="width: {pct}%"></div>
						</div>
						<p class="mt-4 text-sm font-medium text-neutral-700 dark:text-neutral-300">Modules</p>
						<ul class="mt-2 flex flex-col gap-1">
							{#each data.modulesByTrack[track.id] ?? [] as mod (mod.id)}
								<li>
									<a href={'/' + track.id + '/' + mod.id} class="inline-flex min-h-11 flex-wrap items-center gap-2 rounded-lg px-1 text-sm text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">
										<span class="font-medium">{mod.title}</span>
										<span class="text-neutral-500 dark:text-neutral-400">{mounted ? moduleFinishedCount(track.id, mod.id, mod.lessons) + ' of ' + mod.lessons.length + ' finished' : 'Loading progress…'}</span>
									</a>
								</li>
							{/each}
						</ul>
					</div>
				</div>
			{/each}
		</div>
	</section>

	{#if mounted && recentFinished.length > 0}
		<section aria-labelledby="recent-heading" class="mt-12">
			<h2 id="recent-heading" class="text-2xl font-semibold">Recently finished</h2>
			<ul class="mt-4 flex flex-col gap-1">
				{#each recentFinished as lesson (lesson.trackId + '/' + lesson.lessonId)}
					<li>
						<a href={lessonHref(lesson.trackId, lesson.lessonId)} class="inline-flex min-h-11 items-center text-sm text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">
							{lesson.title} <span class="text-neutral-500 dark:text-neutral-400">({trackOf(lesson.trackId)}{#if finishedDate(lesson.trackId, lesson.lessonId)} · {finishedDate(lesson.trackId, lesson.lessonId)}{/if})</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section aria-labelledby="runner-heading" class="mt-12">
		<h2 id="runner-heading" class="text-2xl font-semibold">Runner status</h2>
		<div class="mt-4 rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
			<div class="rounded-2xl bg-neutral-50 p-5 dark:bg-pine-950">
				<RunnerStatus />
			</div>
		</div>
	</section>

	<section aria-labelledby="companion-settings" class="mt-12 scroll-mt-24">
		<h3 id="companion-settings" class="scroll-mt-24 text-base font-medium">Companion settings</h3>
		{#if mounted && !tokenSaved}
			<p class="mt-2 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400">
				No companion token is saved in this browser yet. Pairing happens in any lesson's Companion section: open any lesson that runs code, expand Companion, paste the token, and save. You can also pair here with the Companion box below. See the <a href="/guide#companion" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">guide companion section</a> for the full steps.
			</p>
		{/if}
		<p class="mt-2 flex flex-wrap items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400">
			<span aria-hidden="true" class={`size-2.5 shrink-0 rounded-full ${companionStatusDotClass(companionStatus.kind)}`}></span>
			<span>Companion: {companionStatusPhrase(companionStatus.kind)}</span>
			<button
				type="button"
				onclick={() => void retryCompanionCheck()}
				disabled={companionChecking}
				class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 disabled:cursor-not-allowed disabled:opacity-40 bg-white px-3 py-2 text-sm font-medium text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100"
			>
				{companionChecking ? 'Checking…' : 'Retry check'}
			</button>
		</p>
		<CompanionPairing
			onTokenSaved={() => {
				tokenSaved = !!getCompanionToken();
			}}
		/>
	</section>

	<details class="mt-12">
		<summary class="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-neutral-300 px-4 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Advanced: add lessons and AI help</summary>
		<section id="import-curriculum" aria-labelledby="import-heading" class="mt-6 scroll-mt-24">
			<h2 id="import-heading" class="text-2xl font-semibold">Import a curriculum pack</h2>
			<p class="mt-2 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400">
				Build lessons with any AI (see the <a href="/guide#build-with-ai" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">guide</a>), then import the JSON files here. Or pick one pack.json (a pack is one JSON file with lessons you generated) exported by the build prompt; it expands to the files above. They are checked in your browser first, then written by the loopback companion into the local <code class="font-mono">./content</code> folder. Nothing is sent to a Stepwise server. Importing the same path again overwrites that file. A pack that adds one new lesson to an existing track works too: include the lesson file and the updated module file (module.json) so the lesson registers in its module. Exam lessons import the same way.
			</p>
			<p class="mt-2 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400">
				Launch the companion from the folder that holds your served copy's content folder, or set <code class="font-mono">STEPWISE_CONTENT_ROOT</code> to that content folder. Otherwise imports land where the app does not read. Up to 1000 files, 1 MB each.
			</p>

			<div class="mt-4">
				<div class="mt-2">
					<label for="paste-track" class="text-sm font-medium">Track for single lesson or module paste</label>
					<select id="paste-track" bind:value={pasteTrackId} onchange={() => { pasteModuleId = ''; }} class="mt-1 min-h-11 w-full rounded-lg border border-neutral-300 bg-white p-2 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">
						<option value="">Auto (only track)</option>
						{#each data.tracks as track (track.id)}<option value={track.id}>{track.title}</option>{/each}
					</select>
				</div>
				<div class="mt-2">
					<label for="paste-module" class="text-sm font-medium">Module for single lesson or module paste</label>
					<select id="paste-module" bind:value={pasteModuleId} class="mt-1 min-h-11 w-full rounded-lg border border-neutral-300 bg-white p-2 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">
						<option value="">Auto (from concept or existing id)</option>
						{#if pasteTrackId}
							{#each data.modulesByTrack[pasteTrackId] ?? [] as mod (mod.id)}<option value={`${pasteTrackId}/${mod.id}`}>{mod.title}</option>{/each}
						{:else}
							{#each data.tracks as track (track.id)}<optgroup label={track.title}>{#each data.modulesByTrack[track.id] ?? [] as mod (mod.id)}<option value={`${track.id}/${mod.id}`}>{mod.title}</option>{/each}</optgroup>{/each}
						{/if}
						<option value="__new__">Add new module…</option>
					</select>
				</div>
				<label for="paste-pack" class="mt-2 block text-sm font-medium">Paste a pack file</label>
				<textarea id="paste-pack" bind:value={pasteText} rows={6} aria-label="Paste a pack file" placeholder="Paste stepwise-pack JSON here" class="mt-1 w-full rounded-lg border border-neutral-300 bg-white p-2 font-mono text-xs whitespace-pre-wrap dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"></textarea>
				<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Paste a full pack, one lesson JSON to add or update it, or one module.json. Pick a module to pin a new lesson to it; Add new module with a module paste carrying full lesson objects creates the module and updates the track for you.</p>
				<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Draft saves in this browser automatically.</p>
				<button type="button" onclick={parsePastedPack} class="mt-2 inline-flex min-h-11 items-center rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">Parse pasted pack</button>
				{#if pasteError}<p class="mt-2 rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100" role="alert">{pasteError}</p>{/if}
			</div>

			<div class="mt-4 flex flex-wrap gap-2">
				<label class="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-neutral-300 px-4 py-2 focus-within:ring-2 focus-within:ring-emerald-700 dark:border-neutral-700">
					Choose lesson files
					<input type="file" accept=".json,.md" multiple class="sr-only" onchange={(e) => void stageFiles((e.currentTarget as HTMLInputElement).files)} />
				</label>
				<label class="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-neutral-300 px-4 py-2 focus-within:ring-2 focus-visible:ring-emerald-700 dark:border-neutral-700">
					Choose a folder
					<input type="file" accept=".json,.md" multiple use:folderAttr class="sr-only" onchange={(e) => void stageFiles((e.currentTarget as HTMLInputElement).files)} />
				</label>
				{#if staged.length > 0}
					<button type="button" onclick={() => { staged = []; importResult = null; importError = ''; }} class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-neutral-700">Clear list</button>
				{/if}
			</div>
			<p class="mt-2 text-xs text-neutral-500 dark:text-neutral-400">Folder choice works in Chromium based browsers. In other browsers, choose the JSON files directly; keep their paths like go/modules/01-basics/lessons/01-hello.json.</p>
			<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Staged files are not kept after reload. Import or remove them before leaving this page.</p>

			<p class="sr-only" aria-live="polite">{staged.length > 0 ? okCount + ' of ' + staged.length + ' files ready to import.' : ''}</p>
			{#if staged.length > 0}
				<ul aria-label="Files ready to import" class="mt-4 flex flex-col gap-2">
					{#each staged as file (file.rawPath + '|' + file.path)}
						<li class="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-200 bg-white p-3 text-sm dark:border-pine-800 dark:bg-pine-900">
							{#if file.ok}
								<span class="rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">Ready</span>
							{:else}
								<span class="rounded-full bg-red-700 px-2 py-0.5 text-xs font-bold text-white">Rejected</span>
							{/if}
							<span class="font-mono text-xs break-all">{file.path}</span>
							{#if !file.ok}<span class="w-full text-xs text-red-800 dark:text-red-300">{file.reason}</span>{/if}
						</li>
					{/each}
				</ul>
				<div class="mt-3 flex flex-wrap items-center gap-3">
					<button type="button" disabled={okCount === 0 || importing} onclick={() => void doImport()} class="inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40">{importing ? 'Importing…' : 'Import ' + okCount + ' files'}</button>
					<p class="text-sm text-neutral-600 dark:text-neutral-400">Files above marked Ready are checked in this browser. The companion checks paths again before writing.</p>
				</div>
				<div class="mt-3">
					<button type="button" onclick={downloadStagedZip} class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 bg-white px-4 py-2 font-medium text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100">Download expanded files (.zip)</button>
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Unzip into your Stepwise copy's content folder, then run <code class="font-mono">bun run content:check</code>.</p>
				</div>
			{/if}

			{#if importError}
				<p class="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100" role="alert">{importError}</p>
			{/if}

			{#if importResult}
				<div class="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950" aria-live="polite">
					{#if importResult.targetDir}
						<p class="text-sm text-emerald-950 dark:text-emerald-100">Wrote {importResult.written.length} files to <span class="font-mono break-all">{importResult.targetDir}</span></p>
					{/if}
					{#if importResult.written.length > 0}
						<p class="text-sm font-medium text-emerald-950 dark:text-emerald-100">Written locally:</p>
						<ul class="mt-1 list-disc pl-5 font-mono text-xs text-emerald-950 dark:text-emerald-100">
							{#each importResult.written as path (path)}<li>{path}</li>{/each}
						</ul>
					{:else}
						<p class="text-sm text-emerald-950 dark:text-emerald-100">No files were written.</p>
					{/if}
					{#if importResult.rejected.length > 0}
						<p class="mt-3 text-sm font-medium text-red-900 dark:text-red-100">Rejected by the companion:</p>
						<ul class="mt-1 list-disc pl-5 text-xs text-red-900 dark:text-red-100">
							{#each importResult.rejected as item (item.path)}<li><span class="font-mono">{item.path}</span>: {item.reason}</li>{/each}
						</ul>
					{/if}
					<p class="mt-3 text-sm text-emerald-950 dark:text-emerald-100">Reload the app to see new lessons served locally; if you built the site statically, rebuild it.</p>
				</div>
			{/if}

			<details class="group mt-4 rounded-lg border border-neutral-200 p-4 dark:border-pine-800" open={companionDown || undefined}>
				<summary class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-neutral-300 px-4 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">No companion? Import by hand <span aria-hidden="true" class="inline-block transition-transform group-open:rotate-90">›</span></summary>
				<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
					This path needs a Stepwise clone served locally. Copy the files into that clone's <code class="font-mono">./content</code> folder (see the <a href="/guide#clone" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">guide clone section</a>), then reload that local copy.
				</p>
				<ol class="mt-2 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
					<li>Copy each JSON file into the matching path under <code class="font-mono">./content</code> in the repo folder (for example <code class="font-mono">content/go/modules/01-basics/lessons/01-hello.json</code>).</li>
					<li>Run <code class="font-mono">bun run content:check</code> in the repo folder and fix anything it reports.</li>
					<li>Restart the dev server (<code class="font-mono">bun run dev</code>), then reload this page.</li>
				</ol>
			</details>
		</section>

		<section id="ai-settings" aria-labelledby="ai-settings-heading" class="mt-12 scroll-mt-24">
			<h2 id="ai-settings-heading" class="text-2xl font-semibold">AI help (your own key)</h2>
			<div class="mt-4 flex max-w-2xl flex-col gap-4">
				<div>
					<label for="ai-base-url" class="text-sm font-medium">Base URL</label>
					<input id="ai-base-url" type="text" bind:value={aiBaseUrl} oninput={() => markAiDirty('baseUrl')} placeholder="https://api.openai.com/v1" class="mt-1 min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none" />
				</div>
				<div>
					<label for="ai-model" class="text-sm font-medium">Model</label>
					<input id="ai-model" type="text" bind:value={aiModel} oninput={() => markAiDirty('model')} placeholder="For example gpt-4o-mini" class="mt-1 min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none" />
				</div>
				<div>
					<label for="ai-key" class="text-sm font-medium">API key</label>
					<div class="mt-1 flex gap-2">
						<input id="ai-key" type={aiKeyVisible ? 'text' : 'password'} autocomplete="off" bind:value={aiKey} oninput={() => markAiDirty('key')} class="min-h-11 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none" />
						<button type="button" onclick={() => (aiKeyVisible = !aiKeyVisible)} aria-pressed={aiKeyVisible} aria-label={aiKeyVisible ? 'Hide API key' : 'Show API key'} class="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100">{aiKeyVisible ? 'Hide' : 'Show'}</button>
					</div>
				</div>
				<div>
					<label for="ai-instructions" class="text-sm font-medium">Your instructions (optional)</label>
					<textarea id="ai-instructions" bind:value={aiInstructions} oninput={() => markAiDirty('instructions')} rows={2} class="mt-1 w-full rounded-lg border border-neutral-300 bg-white p-2 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"></textarea>
				</div>
			</div>
			<div class="mt-4 flex flex-wrap gap-2">
				<button type="button" onclick={saveAiSettings} class="inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">Save</button>
				<button type="button" disabled={aiTesting} onclick={() => void testAiConnection()} class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 bg-white px-4 py-2 font-medium text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100">{aiTesting ? 'Testing connection...' : 'Test connection'}</button>
				<button type="button" onclick={clearAiSettings} class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-neutral-700">Clear saved key</button>
			</div>
			<p class="mt-3 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400">
				Your key stays in this browser on this device. It is never sent to Stepwise and is not included in progress export. Questions go directly to the address above.
			</p>
			{#if aiError}<p class="mt-3 max-w-2xl rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100" role="alert">{aiError}</p>{/if}
			{#if aiStatus}<p class="mt-3 text-sm text-emerald-900 dark:text-emerald-100" role="status">{aiStatus}</p>{/if}
		</section>

		<section aria-labelledby="motion-heading" class="mt-12">
			<h2 id="motion-heading" class="text-2xl font-semibold">Motion</h2>
			<div role="group" aria-label="Reduced motion" class="mt-2 inline-flex rounded-lg border border-neutral-300 bg-white p-0.5 dark:border-pine-800 dark:bg-pine-800">
				{#each motionOptions as option (option.value)}
					<button type="button" aria-pressed={reducedMotion === option.value} onclick={() => applyMotion(option.value)} class="inline-flex min-h-11 items-center rounded-md px-3 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none {reducedMotion === option.value ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900' : 'hover:text-emerald-700'}">{option.label}</button>
				{/each}
			</div>
			<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">System uses your operating system setting. Reduce makes motion almost instant. Full allows motion even if your system asks for less.</p>
		</section>

	</details>

	<section aria-labelledby="quick-links-heading" class="mt-12">
		<h2 id="quick-links-heading" class="text-2xl font-semibold">Quick links</h2>
		<ul class="mt-4 flex flex-col gap-1">
			<li><a href="/guide" class="inline-flex min-h-11 items-center text-sm text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Read the setup guide</a></li>
			<li><a href="/guide#build-with-ai" class="inline-flex min-h-11 items-center text-sm text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Build lessons with any AI</a></li>
			<li><a href="#your-data" class="inline-flex min-h-11 items-center text-sm text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Manage progress in Your data above</a></li>
		</ul>
	</section>

	<footer class="mt-16 border-t border-neutral-200 pt-6 dark:border-pine-800">
		<p class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-neutral-600 dark:text-neutral-400">
			<span class="font-semibold text-neutral-900 dark:text-neutral-100">Stepwise</span>
			<a href="/" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Home</a>
			<a href="/guide" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Guide</a>
		</p>
		<p class="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Progress stays in your browser. No accounts.</p>
	</footer>
</main>
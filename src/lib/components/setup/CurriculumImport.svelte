<script lang="ts">
	import { onMount } from 'svelte';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import * as Collapsible from '#lib/components/ui/collapsible/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { toast } from 'svelte-sonner';
	import { lessonSchema, moduleSchema, trackSchema, v } from '#lib/content/schema';
	import {
		resolveImport,
		type ImportSummary,
		type PackFile,
		type PasteCatalog,
	} from '#lib/content/pack';
	import { createZipBlob } from '#lib/content/zip';
	import { invalidateAll } from '$app/navigation';
	import { loadContentOverlay, saveLocalContent, type CompanionCatalog } from '#lib/runner/contentSync';
	import { refreshLocalTracks } from '#lib/runner/localTracks.svelte';
	import type { Module, Track } from '#lib/content/types';
	import { formatImportSuccess, formatImportSummary } from './importSummary';

	interface CatalogLesson {
		trackId: string;
		moduleId: string;
		lessonId: string;
		conceptId: string;
	}

	interface Props {
		tracks?: Track[];
		modulesByTrack?: Record<string, Module[]>;
		catalogLessons?: CatalogLesson[];
		id?: string;
		heading?: string;
	}

	let {
		tracks = [],
		modulesByTrack = {},
		catalogLessons = [],
		id,
		heading = 'Add lessons from an AI',
	}: Props = $props();

	const headingId = $derived(id ? id + '-heading' : undefined);
	const IMPORT_PASTE_KEY = 'stepwise:import-paste';
	const OLD_PASTE_KEY = 'stepwise:dashboard-paste';

	interface StagedFile {
		rawPath: string;
		path: string;
		text: string;
		ok: boolean;
		reason: string;
	}

	interface LocalImportResult {
		written: string[];
		rejected: Array<{ path: string; reason: string }>;
	}

	const CURRICULUM_PATH =
		/^[a-z0-9][a-z0-9-]*\/(track\.json|README\.md|modules\/[a-z0-9-]+\/(module\.json|lessons\/[a-z0-9-]+\.json))$/;

	let pasteLoaded = $state(false);
	let pasteText = $state(
		(() => {
			try {
				if (typeof localStorage === 'undefined') return '';
				return (
					localStorage.getItem(IMPORT_PASTE_KEY) ??
					localStorage.getItem(OLD_PASTE_KEY) ??
					''
				);
			} catch {
				return '';
			}
		})(),
	);
	let importing = $state(false);
	let importError = $state('');
	let preview = $state<{ files: PackFile[]; summary: ImportSummary } | null>(null);
	let previewText = $state('');
	let importResult = $state<LocalImportResult | null>(null);
	let importedTrack = $state<{ id: string; title: string } | null>(null);
	let staged = $state<StagedFile[]>([]);
	let localCatalog = $state<CompanionCatalog>([]);

	async function refreshLocalCatalog(): Promise<void> {
		try {
			localCatalog = (await loadContentOverlay(tracks)).catalog;
		} catch {
			// Cache unavailable: imports fall back to the server catalog.
		}
	}

	onMount(() => {
		pasteLoaded = true;
		void refreshLocalCatalog();
	});

	// Editing the reply after a check or failed save invalidates the old
	// preview, so the download button can never serve stale files.
	$effect(() => {
		const text = pasteText;
		if (preview && previewText !== text) {
			preview = null;
			previewText = '';
			importError = '';
		}
	});

	// Debounced autosave of the paste box only. Staged files are deliberately
	// NOT persisted: their contents can exceed storage limits.
	$effect(() => {
		const text = pasteText;
		if (!pasteLoaded) return;
		const timer = setTimeout(() => {
			try {
				if (text.length > 0) localStorage.setItem(IMPORT_PASTE_KEY, text);
				else localStorage.removeItem(IMPORT_PASTE_KEY);
			} catch {
				// Storage unavailable: the paste simply does not persist.
			}
		}, 400);
		return () => clearTimeout(timer);
	});

	function buildCatalog(): PasteCatalog {
		const lessons = new Map<string, CatalogLesson>();
		for (const lesson of catalogLessons) {
			lessons.set(lesson.trackId + '/' + lesson.lessonId, lesson);
		}
		const modules = new Map<
			string,
			{
				trackId: string;
				moduleId: string;
				conceptIds: string[];
				lessonIds: string[];
				module: Module;
			}
		>();
		for (const [trackId, mods] of Object.entries(modulesByTrack)) {
			for (const m of mods) {
				modules.set(trackId + '/' + m.id, {
					trackId,
					moduleId: m.id,
					conceptIds: m.concepts.map((c) => c.id),
					lessonIds: m.lessons,
					module: m,
				});
			}
		}
		const catalogTracks = new Map<string, { trackId: string; moduleIds: string[]; trackFile: Track }>();
		for (const t of tracks) {
			catalogTracks.set(t.id, { trackId: t.id, moduleIds: t.modules, trackFile: t });
		}
		// Local entries merge over server: a locally created track and a
		// locally modified module.json (with its earlier local lessons) must
		// be the merge base, but server-newer content is never dropped.
		for (const entry of localCatalog) {
			const trackId = entry.track.id;
			const serverTrack = catalogTracks.get(trackId);
			const mergedModuleIds = serverTrack
				? [...serverTrack.moduleIds, ...entry.track.modules.filter((id) => !serverTrack.moduleIds.includes(id))]
				: entry.track.modules;
			catalogTracks.set(trackId, {
				trackId,
				moduleIds: mergedModuleIds,
				trackFile: serverTrack ? { ...serverTrack.trackFile, ...entry.track, modules: mergedModuleIds } : entry.track,
			});
			for (const mod of entry.modules) {
				const key = trackId + '/' + mod.id;
				const serverEntry = modules.get(key);
				if (!serverEntry) {
					modules.set(key, {
						trackId,
						moduleId: mod.id,
						conceptIds: mod.concepts.map((c) => c.id),
						lessonIds: mod.lessons,
						module: mod,
					});
					continue;
				}
				const conceptById = new Map(serverEntry.module.concepts.map((c) => [c.id, c]));
				for (const c of mod.concepts) conceptById.set(c.id, c);
				const mergedConcepts = [...conceptById.values()];
				const lessonConcept = new Map<string, string>();
				for (const l of lessons.values()) if (l.trackId === trackId && l.moduleId === mod.id) lessonConcept.set(l.lessonId, l.conceptId);
				for (const l of entry.lessons) if (l.moduleId === mod.id) lessonConcept.set(l.lessonId, l.conceptId);
				const mergedLessonIds = [...serverEntry.lessonIds];
				for (const lid of mod.lessons) {
					if (mergedLessonIds.includes(lid)) continue;
					const concept = lessonConcept.get(lid);
					let insertAt = mergedLessonIds.length;
					for (let i = mergedLessonIds.length - 1; i >= 0; i--) {
						if (lessonConcept.get(mergedLessonIds[i]) === concept) {
							insertAt = i + 1;
							break;
						}
					}
					mergedLessonIds.splice(insertAt, 0, lid);
				}
				modules.set(key, {
					trackId,
					moduleId: mod.id,
					conceptIds: mergedConcepts.map((c) => c.id),
					lessonIds: mergedLessonIds,
					module: { ...serverEntry.module, ...mod, concepts: mergedConcepts, lessons: mergedLessonIds },
				});
			}
			for (const lesson of entry.lessons) {
				lessons.set(lesson.trackId + '/' + lesson.lessonId, {
					trackId: lesson.trackId,
					moduleId: lesson.moduleId,
					lessonId: lesson.lessonId,
					conceptId: lesson.conceptId,
				});
			}
		}
		return {
			lessons: [...lessons.values()],
			modules: [...modules.values()],
			tracks: [...catalogTracks.values()],
		};
	}

	// Save validated files in this browser's storage. No companion, no disk
	// folder: the lessons are playable from this browser right away.
	async function persistRecord(record: Record<string, string>): Promise<LocalImportResult> {
		importing = true;
		importError = '';
		try {
			const { saved, rejected } = await saveLocalContent(record, tracks);
			const result: LocalImportResult = { written: saved, rejected };
			importResult = result;
			if (result.written.length > 0) {
				// Refresh route data so the nav, dashboard, and import catalog see the
				// new track or lessons without a hard reload.
				void invalidateAll().catch(() => {});
				await refreshLocalCatalog();
				await refreshLocalTracks(tracks);
			}
			return result;
		} catch (err) {
			importError =
				'Could not save in this browser storage: ' +
				(err instanceof Error ? err.message : String(err)) +
				' Download the zip instead, or free browser storage and try again.';
			toast.error('Could not save in this browser. See below, or download the zip instead.');
			return { written: [], rejected: [] };
		} finally {
			importing = false;
		}
	}

	async function saveResolved(
		files: PackFile[],
		summary: ImportSummary,
		submittedText: string,
	): Promise<void> {
		const record: Record<string, string> = {};
		for (const f of files) record[f.path] = f.content;
		importedTrack = null;
		const result = await persistRecord(record);
		if (result.written.length === 0) return;
		importedTrack = { id: summary.trackId, title: summary.trackTitle };
		if (result.rejected.length > 0) {
			toast.error('Some files were not saved. See below for the list.');
			return;
		}
		toast.success(formatImportSuccess(summary));
		if (pasteText === submittedText) {
			pasteText = '';
			try {
				localStorage.removeItem(IMPORT_PASTE_KEY);
				localStorage.removeItem(OLD_PASTE_KEY);
			} catch {
				// Storage unavailable: nothing to clear.
			}
		}
	}

	async function importPasted(): Promise<void> {
		if (importing || !pasteText.trim()) return;
		// Confirm tap: a checked reply is already waiting, so save it now.
		if (preview && previewText === pasteText) {
			await saveResolved(preview.files, preview.summary, pasteText);
			return;
		}
		importError = '';
		importResult = null;
		preview = null;
		const submittedText = pasteText;
		await refreshLocalCatalog();
		const resolved = resolveImport(submittedText, buildCatalog());
		if (!resolved.ok) {
			importError = resolved.error;
			return;
		}
		preview = { files: resolved.files, summary: resolved.summary };
		previewText = submittedText;
	}

	function downloadRecord(files: Record<string, string>, filename: string): void {
		if (Object.keys(files).length === 0) return;
		const blob = createZipBlob(files);
		const url = URL.createObjectURL(blob);
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = filename;
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		URL.revokeObjectURL(url);
		toast.success('Lesson files downloaded.');
	}

	function downloadPreviewZip(): void {
		if (!preview) return;
		const record: Record<string, string> = {};
		for (const f of preview.files) record[f.path] = f.content;
		downloadRecord(record, 'stepwise-lessons.zip');
	}

	function downloadStagedZip(): void {
		const record: Record<string, string> = {};
		for (const f of staged.filter((file) => file.ok)) record[f.path] = f.text;
		downloadRecord(record, 'stepwise-lessons.zip');
	}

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
					'Path must look like <track>/track.json, <track>/README.md, <track>/modules/<module>/module.json, or <track>/modules/<module>/lessons/<lesson>.json.',
			};
		}
		if (path.endsWith('/README.md')) {
			return base;
		}
		let parsed: unknown;
		try {
			parsed = JSON.parse(text);
		} catch (err) {
			return {
				...base,
				ok: false,
				reason: 'Not valid JSON: ' + (err instanceof Error ? err.message : String(err)),
			};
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
			return {
				...base,
				ok: false,
				reason: 'Schema: ' + at + ' ' + (issue?.message ?? 'wrong shape'),
			};
		}
		return base;
	}

	async function stageFiles(list: FileList | File[] | null): Promise<void> {
		if (importing || !list || list.length === 0) return;
		await refreshLocalCatalog();
		importResult = null;
		importError = '';
		const next: StagedFile[] = [];
		for (const file of Array.from(list)) {
			const rel =
				file.webkitRelativePath && file.webkitRelativePath.length > 0
					? file.webkitRelativePath
					: file.name;
			const isFolderFile = !!(file.webkitRelativePath && file.webkitRelativePath.length > 0);
			if (staged.length + next.length >= 1000) {
				next.push({
					rawPath: rel,
					path: normalizePath(rel),
					text: '',
					ok: false,
					reason: 'Batch limit is 1000 files; this file was not staged.',
				});
				continue;
			}
			if (file.size > 1024 * 1024) {
				next.push({
					rawPath: rel,
					path: normalizePath(rel),
					text: '',
					ok: false,
					reason: 'File is over 1 MB.',
				});
				continue;
			}
			const text = await file.text();
			if (!isFolderFile) {
				const resolved = resolveImport(text, buildCatalog());
				if (resolved.ok) {
					for (const expanded of resolved.files) {
						if (staged.length + next.length >= 1000) {
							next.push({
								rawPath: rel,
								path: expanded.path,
								text: '',
								ok: false,
								reason: 'Batch limit is 1000 files; this file was not staged.',
							});
							continue;
						}
						next.push(validateStaged(expanded.path, expanded.content));
					}
					continue;
				}
			}
			next.push(validateStaged(rel, text));
		}
		staged = [...staged, ...next];
	}

	function folderAttr(node: HTMLInputElement) {
		node.setAttribute('webkitdirectory', '');
	}

	async function onPickFiles(event: Event): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const files = input.files ? Array.from(input.files) : [];
		await stageFiles(files);
		// Reset so choosing the same file again fires change.
		input.value = '';
	}

	const okCount = $derived(staged.filter((f) => f.ok).length);

	const importedLesson = $derived.by(
		(): { trackId: string; lessonId: string } | null => {
			if (!importResult) return null;
			const lessonPattern = /^([^/]+)\/modules\/[^/]+\/lessons\/([^/]+)\.json$/;
			const lessons: Array<{ trackId: string; lessonId: string }> = [];
			for (const writtenPath of importResult.written) {
				const match = lessonPattern.exec(writtenPath.replace(/\\/g, '/'));
				const trackId = match?.[1];
				const lessonId = match?.[2];
				if (trackId && lessonId) lessons.push({ trackId, lessonId });
			}
			return lessons.length === 1 ? (lessons[0] ?? null) : null;
		},
	);

	async function importStaged(): Promise<void> {
		const ready = staged.filter((f) => f.ok);
		if (ready.length === 0 || importing) return;
		importError = '';
		importResult = null;
		const record: Record<string, string> = {};
		for (const f of ready) record[f.path] = f.text;
		importedTrack = null;
		const result = await persistRecord(record);
		if (result.written.length > 0 && result.rejected.length === 0) {
			staged = [];
			toast.success(
				'Saved ' +
					result.written.length +
					(result.written.length === 1 ? ' file' : ' files') +
					' in this browser.',
			);
		} else if (result.written.length > 0) {
			toast.error('Some files were not saved. See below for the list.');
		}
	}

	function clearStaged(): void {
		staged = [];
		importResult = null;
		importError = '';
	}

	async function pasteFromClipboard(): Promise<void> {
		const box = document.getElementById('import-paste');
		if (!navigator.clipboard?.readText) {
			toast.error('This browser cannot read the clipboard here. Tap the box and paste instead.');
			box?.focus();
			return;
		}
		try {
			const t = await navigator.clipboard.readText();
			if (t) {
				pasteText = t;
				toast.success('Pasted from clipboard.');
			} else {
				toast.error('Clipboard is empty. Copy the AI reply first, then try again.');
				box?.focus();
			}
		} catch {
			toast.error('Clipboard read was blocked by the browser. Tap the box and paste instead.');
			box?.focus();
		}
	}
</script>

<div id={id} class="w-full min-w-0">
	{#if heading}
		<h3 id={headingId} class="text-lg font-semibold">{heading}</h3>
	{/if}
	<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
		Paste the AI's final reply here (the whole message is fine; the app finds the JSON block in
		it). Tap Check reply first: nothing is saved until you confirm. Lessons then save in this
		browser.
	</p>

	<div class="mt-4">
		<Label for="import-paste" class="leading-5 font-medium">Paste the AI reply</Label>
		<Textarea
			id="import-paste"
			bind:value={pasteText}
			rows={10}
			placeholder="Paste the JSON reply here"
			class="field-sizing-fixed mt-1 w-full border-neutral-300 bg-white p-3 font-mono text-sm leading-relaxed whitespace-pre-wrap focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100 md:text-sm"
		/>
		<div class="mt-1 flex flex-wrap items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400">
			<p>Your draft saves in this browser while you type.</p>
			{#if pasteText}
				<p>{pasteText.length} characters</p>
			{/if}
			<Button
				type="button"
				variant="outline"
				onclick={() => void pasteFromClipboard()}
				class="min-h-11 rounded-md border border-neutral-300 px-4 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
			>
				Paste from clipboard
			</Button>
		</div>
	</div>

	<div class="mt-3 flex flex-wrap items-center gap-3">
		<Button
			type="button"
			variant="default"
			disabled={!pasteText.trim() || importing}
			onclick={() => void importPasted()}
			class="min-h-11 rounded-md px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
		>
			{importing
				? 'Importing...'
				: preview && previewText === pasteText
					? 'Import lessons'
					: 'Check reply'}
		</Button>
		{#if !pasteText.trim()}
			<p class="text-sm text-neutral-500 dark:text-neutral-400">Paste a reply above first, then tap Check reply.</p>
		{/if}
	</div>
	<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
		Safe to retry: a lesson with the same id replaces the old copy, new lessons join their module,
		and nothing else is deleted. To remove imported lessons later, use
		<a href="/lessons" class="inline-flex min-h-11 items-center font-medium text-emerald-800 underline hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">All lessons</a>.
	</p>

	{#if importError}
		<p
			role="alert"
			class="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
		>
			{importError}
			{#if importError.includes('JSON') || importError.includes('Stepwise')}
				<span class="mt-1 block">Tip: paste the AI's final reply (the one with the JSON block) after you approve its plan. The first questions-only reply has no lesson JSON to import.</span>
			{/if}
		</p>
	{/if}

	{#if preview}
		<div
			class="mt-4 rounded-xl border border-neutral-200 bg-white p-4 dark:border-pine-800 dark:bg-pine-900"
			aria-live="polite"
		>
			<p class="font-medium">{formatImportSummary(preview.summary)}</p>
			{#if preview.summary.modules.length > 0}
				<ul class="mt-2 space-y-1 text-sm text-neutral-600 dark:text-neutral-400">
					{#each preview.summary.modules as mod (mod.id)}
						<li>
							{mod.title} · {mod.lessonCount}
							{mod.lessonCount === 1 ? 'lesson' : 'lessons'}{mod.isNew ? ' · new' : ''}
						</li>
					{/each}
				</ul>
			{/if}
			<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
				{preview.summary.fileCount}
				{preview.summary.fileCount === 1 ? 'file' : 'files'} ready.
			</p>
			{#if importing}
				<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Saving in this browser...</p>
			{:else}
				<p class="mt-1 text-sm font-medium text-neutral-700 dark:text-neutral-200">Looks right? Tap Import lessons above to save.</p>
			{/if}
		</div>
	{/if}

	{#if importResult}
		<div
			class="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950"
			aria-live="polite"
		>
			<p class="font-medium text-emerald-950 dark:text-emerald-100">
				Saved {importResult.written.length}
				{importResult.written.length === 1 ? 'file' : 'files'} in this browser.
			</p>
			{#if importResult.rejected.length > 0}
				<div role="alert" class="mt-2 text-sm text-red-900 dark:text-red-100">
					<p>Not saved:</p>
					<ul class="mt-1 list-disc space-y-1 pl-5">
						{#each importResult.rejected as item (item.path + '|' + item.reason)}
							<li>
								<span class="font-mono break-all">{item.path}</span>: {item.reason}
							</li>
						{/each}
					</ul>
				</div>
			{/if}
			<div class="mt-3 flex flex-wrap items-center gap-3">
				{#if importedLesson}
					<Button
						href={'/learn/' + importedLesson.trackId + '/' + importedLesson.lessonId}
						variant="default"
						class="min-h-11 rounded-md px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
					>
						Open my lesson
					</Button>
				{/if}
				<Button
					href={importedTrack ? '/' + importedTrack.id : '/lessons'}
					variant={importedLesson ? 'outline' : 'default'}
					class="min-h-11 rounded-md px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
				>
					{importedTrack ? 'Open ' + importedTrack.title : 'Open the lesson list'}
				</Button>
				{#if importedTrack}
					<a
						href="/lessons"
						class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 bg-white px-4 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-900"
					>
						All lessons
					</a>
				{/if}
				{#if preview}
					<Button
						type="button"
						variant="outline"
						disabled={importing}
						onclick={downloadPreviewZip}
						class="min-h-11 rounded-md border border-neutral-300 px-4 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-transparent"
					>
						Download lessons (.zip, for a clone)
					</Button>
				{/if}
			</div>
			{#if importResult.written.length > 0}
				<p class="mt-2 text-sm text-emerald-900 dark:text-emerald-200">
					These lessons live in this browser only, on this device. Clearing this site's browser
					data removes them. The zip puts them in a repo clone instead.
				</p>
			{/if}
			{#if importResult.written.length > 0}
				<Collapsible.Root class="mt-3">
					<Collapsible.Trigger
						class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
					>
						Files saved<ChevronDownIcon
							class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180"
							aria-hidden="true"
						/>
					</Collapsible.Trigger>
					<Collapsible.Content class="mt-2">
						<ul class="space-y-1 font-mono text-xs break-all">
							{#each importResult.written as path (path)}
								<li>{path}</li>
							{/each}
						</ul>
					</Collapsible.Content>
				</Collapsible.Root>
			{/if}
		</div>
	{/if}

	<Collapsible.Root class="mt-4">
		<Collapsible.Trigger
			class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
		>
			Or choose files or a folder<ChevronDownIcon
				class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180"
				aria-hidden="true"
			/>
		</Collapsible.Trigger>
		<Collapsible.Content class="mt-3">
			<p class="max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
				For a reply saved as a .json file, loose lesson files, or a whole track folder. Files are
				checked here first. Limit: 1000 files, 1 MB each.
			</p>
			<div class="mt-3 flex flex-wrap items-center gap-3">
				<label
					class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-4 py-2 font-medium hover-surface focus-within:ring-2 focus-within:ring-emerald-700 dark:border-input {importing
						? 'pointer-events-none opacity-40'
						: 'cursor-pointer'}"
				>
					Choose files
					<input
						type="file"
						multiple
						accept=".json,application/json,.md"
						disabled={importing}
						class="sr-only"
						onchange={(event) => void onPickFiles(event)}
					/>
				</label>
				<label
					class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-4 py-2 font-medium hover-surface focus-within:ring-2 focus-within:ring-emerald-700 dark:border-input {importing
						? 'pointer-events-none opacity-40'
						: 'cursor-pointer'}"
				>
					Choose folder
					<input
						type="file"
						multiple
						use:folderAttr
						disabled={importing}
						class="sr-only"
						onchange={(event) => void onPickFiles(event)}
					/>
				</label>
			</div>
			{#if staged.length > 0}
				<ul aria-label="Files ready to import" class="mt-3 space-y-1 text-sm">
					{#each staged as file, i (file.rawPath + '|' + file.path + '|' + i)}
						<li>
							<span class="font-mono break-all">{file.path}</span>{#if !file.ok}<span
									class="block text-red-700 dark:text-red-300"
								>
									{file.reason}</span
								>{/if}
						</li>
					{/each}
				</ul>
				<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400" aria-live="polite">
					{okCount} of {staged.length}
					{staged.length === 1 ? 'file' : 'files'} ready to import.
				</p>
				<div class="mt-3 flex flex-wrap items-center gap-3">
					<Button
						type="button"
						variant="default"
						disabled={okCount === 0 || importing}
						onclick={() => void importStaged()}
						class="min-h-11 rounded-md px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
					>
						{importing ? 'Importing...' : 'Import chosen files'}
					</Button>
					<Button
						type="button"
						variant="outline"
						disabled={importing || okCount === 0}
						onclick={downloadStagedZip}
						class="min-h-11 rounded-md border border-neutral-300 px-4 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
					>
						Download chosen files (.zip)
					</Button>
					<Button
						type="button"
						variant="outline"
						disabled={importing}
						onclick={clearStaged}
						class="min-h-11 rounded-md border border-neutral-300 px-4 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
					>
						Clear
					</Button>
				</div>
			{/if}
		</Collapsible.Content>
	</Collapsible.Root>

	<Collapsible.Root class="mt-3">
		<Collapsible.Trigger
			class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
		>
			How it works<ChevronDownIcon
				class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180"
				aria-hidden="true"
			/>
		</Collapsible.Trigger>
		<Collapsible.Content class="mt-2">
			<p class="max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
				Everything stays in this browser. Imported lessons save in this browser's storage on this
				device; no file is written to a folder on disk and nothing goes to a Stepwise server.
				Import checks structure only; compile proof is <code
					class="font-mono">bun run content:check</code
				> in a clone.
			</p>
			<div class="mt-3 flex flex-wrap items-center gap-3">
				<a
					href="/setup/build#build-with-ai"
					class="inline-flex min-h-11 items-center rounded-md px-1 font-medium text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
				>
					Open the build steps to copy the prompt
				</a>
			</div>
		</Collapsible.Content>
	</Collapsible.Root>
</div>
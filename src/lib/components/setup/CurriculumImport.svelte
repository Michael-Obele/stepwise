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
	import { companionBaseUrl, getCompanionToken } from '#lib/runner/clientRun';
	import {
		ensureCompanionStatusPolling,
		resolveCompanionRequestBaseUrl,
	} from '#lib/runner/companionStatus.svelte';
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

	interface CompanionImportResult {
		written: string[];
		rejected: Array<{ path: string; reason: string }>;
		targetDir?: string;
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
	let companionDown = $state(false);
	let preview = $state<{ files: PackFile[]; summary: ImportSummary } | null>(null);
	let previewText = $state('');
	let importResult = $state<CompanionImportResult | null>(null);
	let importedTrack = $state<{ id: string; title: string } | null>(null);
	let staged = $state<StagedFile[]>([]);

	onMount(() => {
		pasteLoaded = true;
		ensureCompanionStatusPolling();
	});

	// Editing the reply after a check or failed save invalidates the old
	// preview, so the download button can never serve stale files.
	$effect(() => {
		const text = pasteText;
		if (preview && previewText !== text) {
			preview = null;
			previewText = '';
			importError = '';
			companionDown = false;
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
		return {
			lessons: catalogLessons,
			modules: Object.entries(modulesByTrack).flatMap(([trackId, mods]) =>
				mods.map((m) => ({
					trackId,
					moduleId: m.id,
					conceptIds: m.concepts.map((c) => c.id),
					lessonIds: m.lessons,
					module: m,
				})),
			),
			tracks: tracks.map((t) => ({
				trackId: t.id,
				moduleIds: t.modules,
				trackFile: t,
			})),
		};
	}

	function shortError(message: string): string {
		const first = message.split('.')[0] ?? message;
		const short = first.length > 140 ? first.slice(0, 140) + '...' : first;
		return 'Import failed: ' + short;
	}

	type PostOutcome =
		| { kind: 'ok'; result: CompanionImportResult }
		| { kind: 'no-token' }
		| { kind: 'error'; message: string };

	async function postToCompanion(files: Record<string, string>): Promise<PostOutcome> {
		const token = getCompanionToken();
		if (!token) return { kind: 'no-token' };
		importing = true;
		let base = companionBaseUrl();
		try {
			base = await resolveCompanionRequestBaseUrl();
			const response = await fetch(base + '/import-curriculum', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					'x-stepwise-token': token,
				},
				body: JSON.stringify({ files }),
				signal: AbortSignal.timeout(30_000),
			});
			if (!response.ok) {
				if (response.status === 401) {
					return {
						kind: 'error',
						message: 'Companion rejected the saved token. Paste the token from its terminal again.',
					};
				}
				let message = 'Companion answered status ' + response.status + '.';
				try {
					const body = (await response.json()) as {
						message?: string;
						error?: string;
						origin?: string;
						configPath?: string;
					};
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
				return { kind: 'error', message };
			}
			return { kind: 'ok', result: (await response.json()) as CompanionImportResult };
		} catch {
			return {
				kind: 'error',
				message:
					'The companion did not answer at ' +
					base +
					'. Start it with stepwise-companion (curl install), bun stepwise-companion.mjs (downloaded file), or bun run companion (repo clone), or download the files and unzip them into your content folder.',
			};
		} finally {
			importing = false;
		}
	}

	function finishOutcome(
		outcome: PostOutcome,
		successMessage: string,
		clearPaste: boolean,
		submittedText = '',
	): boolean {
		if (outcome.kind === 'no-token') {
			companionDown = true;
			return false;
		}
		if (outcome.kind === 'error') {
			companionDown = true;
			importError = outcome.message;
			toast.error('Companion did not save the files. See below, or download them instead.');
			return false;
		}
		importResult = outcome.result;
		if (outcome.result.written.length > 0) {
			// Refresh route data so the nav, dashboard, and import catalog see the
			// new track or lessons without a hard reload.
			void invalidateAll().catch(() => {});
		}
		if (outcome.result.rejected.length > 0) {
			toast.error('Some files were rejected. See below for the list.');
			return false;
		}
		toast.success(successMessage);
		if (clearPaste && pasteText === submittedText) {
			pasteText = '';
			try {
				localStorage.removeItem(IMPORT_PASTE_KEY);
				localStorage.removeItem(OLD_PASTE_KEY);
			} catch {
				// Storage unavailable: nothing to clear.
			}
		}
		return true;
	}

	async function saveResolved(
		files: PackFile[],
		summary: ImportSummary,
		submittedText: string,
	): Promise<void> {
		const record: Record<string, string> = {};
		for (const f of files) record[f.path] = f.content;
		importedTrack = null;
		const outcome = await postToCompanion(record);
		finishOutcome(outcome, formatImportSuccess(summary), true, submittedText);
		if (outcome.kind === 'ok' && outcome.result.written.length > 0) {
			importedTrack = { id: summary.trackId, title: summary.trackTitle };
		}
	}

	async function importPasted(): Promise<void> {
		if (importing || !pasteText.trim()) return;
		importError = '';
		importResult = null;
		companionDown = false;
		preview = null;
		const submittedText = pasteText;
		const resolved = resolveImport(submittedText, buildCatalog());
		if (!resolved.ok) {
			importError = resolved.error;
			toast.error(shortError(resolved.error));
			return;
		}
		preview = { files: resolved.files, summary: resolved.summary };
		previewText = submittedText;
		await saveResolved(resolved.files, resolved.summary, submittedText);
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

	async function copyPrompt(): Promise<void> {
		try {
			const response = await fetch('/prompts/build-stepwise-pack.md');
			if (!response.ok) throw new Error('prompt fetch failed');
			const text = await response.text();
			await navigator.clipboard.writeText(text);
			toast.success('Prompt copied. Paste it into any AI chat or coding agent.');
		} catch {
			toast.error('Copy failed. Open the prompt and copy it by hand.');
		}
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
		importResult = null;
		importError = '';
		companionDown = false;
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
		companionDown = false;
		const record: Record<string, string> = {};
		for (const f of ready) record[f.path] = f.text;
		const outcome = await postToCompanion(record);
		let successMessage = '';
		if (outcome.kind === 'ok') {
			successMessage =
				'Saved ' +
				outcome.result.written.length +
				(outcome.result.written.length === 1 ? ' file.' : ' files.');
		}
		importedTrack = null;
		finishOutcome(outcome, successMessage, false);
		if (outcome.kind === 'ok' && outcome.result.rejected.length === 0) {
			staged = [];
		}
	}

	function clearStaged(): void {
		staged = [];
		importResult = null;
		importError = '';
		companionDown = false;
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
		Paste the AI's whole reply here. The app finds the JSON, checks it, and adds the lessons to
		your copy.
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
			class="min-h-11 rounded-md bg-neutral-900 px-4 py-2 font-medium text-white hover-invert focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900"
		>
			{importing ? 'Importing...' : 'Import lessons'}
		</Button>
	</div>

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
				<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Saving to your copy...</p>
			{/if}
		</div>
	{/if}

	{#if companionDown}
		<div
			class="mt-3 rounded-xl border border-neutral-200 bg-white p-4 dark:border-pine-800 dark:bg-pine-900"
			aria-live="polite"
		>
			<p class="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
				Import checked your reply, but saving into Stepwise needs the companion helper app — it writes the files and runs code on your machine. Pair it once, then import again. The zip download is for people running Stepwise from a repo clone.
			</p>
			<div class="mt-2 flex flex-wrap items-center gap-3">
				<a
					href="/dashboard#companion-settings"
					class="inline-flex min-h-11 items-center rounded-md px-1 font-medium text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
				>
					Pair the companion
				</a>
				{#if preview}
					<Button
						type="button"
						variant="outline"
						disabled={importing}
						onclick={downloadPreviewZip}
						class="min-h-11 rounded-md border border-neutral-300 px-4 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
					>
						Download lessons (.zip, for a clone)
					</Button>
				{/if}
				{#if staged.length > 0}
					<Button
						type="button"
						variant="outline"
						disabled={importing || okCount === 0}
						onclick={downloadStagedZip}
						class="min-h-11 rounded-md border border-neutral-300 px-4 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
					>
						Download chosen files (.zip)
					</Button>
				{/if}
			</div>
		</div>
	{/if}

	{#if importResult}
		<div
			class="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950"
			aria-live="polite"
		>
			<p class="font-medium text-emerald-950 dark:text-emerald-100">
				Saved {importResult.written.length}
				{importResult.written.length === 1 ? 'file' : 'files'}{#if importResult.targetDir}
					to <span class="break-all">{importResult.targetDir}</span>{/if}.
			</p>
			{#if importResult.rejected.length > 0}
				<div role="alert" class="mt-2 text-sm text-red-900 dark:text-red-100">
					<p>Rejected by the companion:</p>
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
					<a
						href={'/learn/' + importedLesson.trackId + '/' + importedLesson.lessonId}
						class="inline-flex min-h-11 items-center rounded-md bg-neutral-900 px-4 py-2 font-medium text-white hover-invert focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900"
					>
						Open my lesson
					</a>
				{/if}
				<a
					href={importedTrack ? '/' + importedTrack.id : '/lessons'}
					class="inline-flex min-h-11 items-center rounded-md bg-neutral-900 px-4 py-2 font-medium text-white hover-invert focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900"
				>
					{importedTrack ? 'Open ' + importedTrack.title : 'Open the lesson list'}
				</a>
				{#if importedTrack}
					<a
						href="/lessons"
						class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 bg-white px-4 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-900"
					>
						All lessons
					</a>
				{/if}
			</div>
			{#if importResult.written.length > 0}
				<p class="mt-2 text-sm text-emerald-900 dark:text-emerald-200">
					New lessons are live in this copy. If you built the site statically, rebuild it first.
				</p>
			{/if}
			{#if importResult.written.length > 0}
				<Collapsible.Root class="mt-3">
					<Collapsible.Trigger
						class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
					>
						Files written<ChevronDownIcon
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
						class="min-h-11 rounded-md bg-neutral-900 px-4 py-2 font-medium text-white hover-invert focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900"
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
				Everything stays on your computer. The companion writes into ./content on this machine.
				Nothing goes to a Stepwise server. Import checks structure only; compile proof is <code
					class="font-mono">bun run content:check</code
				> in a clone.
			</p>
			<div class="mt-3 flex flex-wrap items-center gap-3">
				<Button
					type="button"
					variant="outline"
					onclick={() => void copyPrompt()}
					class="min-h-11 rounded-md border border-neutral-300 px-4 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
				>
					Copy lesson-building prompt
				</Button>
				<a
					href="/setup/build#build-with-ai"
					class="inline-flex min-h-11 items-center rounded-md px-1 font-medium text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
				>
					Open the build steps
				</a>
			</div>
		</Collapsible.Content>
	</Collapsible.Root>
</div>
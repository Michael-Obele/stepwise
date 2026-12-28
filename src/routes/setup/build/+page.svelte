<script lang="ts">
	import CheckIcon from '@lucide/svelte/icons/check';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import { File, Folder, Tree } from '#lib/components/magic/file-tree/index.js';
	import { onMount } from 'svelte';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import * as Collapsible from '#lib/components/ui/collapsible/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { buildCatalogOverview, trackLessonCount, NEW_TRACK_SELECTION } from './catalogOverview';
	import { toast } from 'svelte-sonner';
	import { useHighlightedCode } from '#lib/components/hooks/use-highlighted-code.svelte.js';
	import type { PageProps } from './$types';
	import { CMD_BUN_VERSION, CMD_COMPANION_FILE, CMD_INSTALL_CURL, CMD_INSTALL_PS } from '#lib/components/setup/commands.js';
	import CommandBlock from '#lib/components/setup/CommandBlock.svelte';
	import CurriculumImport from '#lib/components/setup/CurriculumImport.svelte';
	import SetupSubnav from '../SetupSubnav.svelte';

	let { data }: PageProps = $props();
	const BUILD_SECTIONS = [
		{ id: 'build-with-ai', label: 'Build with AI' },
		{ id: 'import', label: 'Import' },
		{ id: 'downloads', label: 'For developers' }
	];

	// Single source of truth: static/prompts/build-stepwise-pack.md, served at
	// /prompts/build-stepwise-pack.md. Copy and preview both use this fetched
	// text, so the page can never drift from the file.
	let buildPrompt = $state('');
	let promptError = $state(false);
	let promptOpen = $state(false);
	let promptPromise: Promise<string> | undefined;
	const BUILD_TRACK_KEY = 'stepwise:build-track';
	const BUILD_COPIED_KEY = 'stepwise:build-copied';
	function readStorage(key: string): string {
		try {
			return typeof localStorage === 'undefined' ? '' : (localStorage.getItem(key) ?? '');
		} catch {
			return '';
		}
	}
	let selectedTrack = $state(readStorage(BUILD_TRACK_KEY));
	let copiedTrack = $state<string | null>(null);
	try {
		const savedCopied = readStorage(BUILD_COPIED_KEY);
		if (savedCopied) copiedTrack = (JSON.parse(savedCopied) as { track?: string }).track ?? '';
	} catch {
		copiedTrack = null;
	}
	$effect(() => {
		try {
			if (selectedTrack) localStorage.setItem(BUILD_TRACK_KEY, selectedTrack);
			else localStorage.removeItem(BUILD_TRACK_KEY);
		} catch {
			// Storage unavailable: the choice simply does not persist.
		}
	});
	const catalogOverview = $derived(buildCatalogOverview(selectedTrack, data.tracks, data.modulesByTrack, data.catalogLessons));
	const copyText = $derived(catalogOverview ? buildPrompt + '\n\n' + catalogOverview : buildPrompt);
	const selectedTrackTitle = $derived(data.tracks.find((t) => t.id === selectedTrack)?.title ?? null);
	const copiedCurrent = $derived(copiedTrack !== null && copiedTrack === selectedTrack);
	const copiedTrackTitle = $derived(copiedTrack ? (data.tracks.find((t) => t.id === copiedTrack)?.title ?? null) : null);

	async function loadPrompt(): Promise<string> {
		if (!promptPromise) {
			promptPromise = fetch('/prompts/build-stepwise-pack.md')
				.then((r) => {
					if (!r.ok) throw new Error('prompt fetch failed');
					return r.text();
				})
				.then((text) => {
					promptError = false;
					buildPrompt = text;
					return text;
				})
				.catch(() => {
					promptError = true;
					promptPromise = undefined;
					return buildPrompt;
				});
		}
		return promptPromise;
	}

	onMount(() => {
		void loadPrompt();
	});

	async function copyPrompt(): Promise<void> {
		try {
			await loadPrompt();
			if (!copyText) throw new Error('prompt unavailable');
			await navigator.clipboard.writeText(copyText);
			copiedTrack = selectedTrack;
			try {
				localStorage.setItem(BUILD_COPIED_KEY, JSON.stringify({ track: selectedTrack, at: Date.now() }));
			} catch {
				// Storage unavailable: the copied state lasts for this visit only.
			}
			toast.success(catalogOverview ? 'Prompt copied with your catalog attached. Paste it into any AI chat or coding agent.' : 'Prompt copied. Paste it into any AI chat or coding agent.');
		} catch {
			toast.error('Copy failed. Open the prompt and copy it by hand.');
			promptOpen = true;
		}
	}

	async function openPrompt(): Promise<void> {
		await loadPrompt();
		promptOpen = true;
	}

	const CMD_VERIFY_ALL = 'dart --version\ngo version\ncargo --version\npython3 --version';
	const CMD_SCOPED_UNIX =
		'mkdir -p /tmp/stepwise-scoped\ncp -R content/<track> /tmp/stepwise-scoped/';
	const CMD_SCOPED_PS = [
		'New-Item -ItemType Directory -Force "$env:TEMP\\stepwise-scoped" | Out-Null',
		'Copy-Item -Recurse content\\<track> "$env:TEMP\\stepwise-scoped\\"'
	].join('\n');
	const bunVersionLines = useHighlightedCode(() => CMD_BUN_VERSION, () => 'bash');
	const verifyAllLines = useHighlightedCode(() => CMD_VERIFY_ALL, () => 'bash');
	const curlLines = useHighlightedCode(() => CMD_INSTALL_CURL, () => 'bash');
	const installPsLines = useHighlightedCode(() => CMD_INSTALL_PS, () => 'bash');
	const companionFileLines = useHighlightedCode(() => CMD_COMPANION_FILE, () => 'bash');
	const scopedUnixLines = useHighlightedCode(() => CMD_SCOPED_UNIX, () => 'bash');
	const scopedPsLines = useHighlightedCode(() => CMD_SCOPED_PS, () => 'bash');

	let downloadsOpen = $state(false);
</script>

<svelte:head>
	<title>Build your own lessons: Stepwise</title>
	<meta
		name="description"
		content="Give any AI the prompt, paste its reply, and the app adds the lessons. Downloads for the prompt, skill, and companion."
	/>
</svelte:head>

<SetupSubnav sections={BUILD_SECTIONS} label="Build sections" />

<main id="build-ai" class="mx-auto w-full max-w-4xl scroll-mt-32 px-4 pt-6 pb-28 md:pb-10">
	<a href="/setup" class="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"><ArrowLeft class="size-4" aria-hidden="true" />All setup</a>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Build your own lessons</h1>
	<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Give any AI the prompt. Paste its reply. The app adds the lessons. No files to upload.</p>

	<ol aria-label="How adding a lesson works" class="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
		<li aria-current={copiedTrack === null ? 'step' : undefined} class="inline-flex min-h-11 items-center gap-2 font-medium">
			{#if copiedTrack !== null}
				<span class="inline-flex size-6 items-center justify-center rounded-full bg-emerald-700 text-white dark:bg-emerald-600"><CheckIcon class="size-4" aria-hidden="true" /></span><span class="text-neutral-500 dark:text-neutral-400">Prompt copied</span>
			{:else}
				<span class="inline-flex size-6 items-center justify-center rounded-full border-2 border-emerald-700 font-semibold text-emerald-800 dark:border-emerald-300 dark:text-emerald-200">1</span>Copy the prompt
			{/if}
		</li>
		<li aria-hidden="true" class="hidden text-neutral-400 min-[480px]:inline">→</li>
		<li aria-current={copiedTrack !== null ? 'step' : undefined} class="inline-flex min-h-11 items-center gap-2 font-medium">
			<span class="inline-flex size-6 items-center justify-center rounded-full border-2 {copiedTrack !== null ? 'border-emerald-700 font-semibold text-emerald-800 dark:border-emerald-300 dark:text-emerald-200' : 'border-neutral-300 text-neutral-500 dark:border-neutral-600 dark:text-neutral-400'}">2</span>Paste it in an AI chat
		</li>
		<li aria-hidden="true" class="hidden text-neutral-400 min-[480px]:inline">→</li>
		<li class="inline-flex min-h-11 items-center gap-2 font-medium text-neutral-600 dark:text-neutral-300">
			<span class="inline-flex size-6 items-center justify-center rounded-full border-2 border-neutral-300 font-semibold text-neutral-500 dark:border-neutral-600 dark:text-neutral-400">3</span>Paste the reply back here
		</li>
	</ol>

	{#if copiedTrack !== null}
		<div class="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950" role="status">
			<p class="text-sm leading-relaxed text-emerald-950 dark:text-emerald-100">
				<strong>Prompt copied{#if copiedTrackTitle}{' with '}{copiedTrackTitle} attached{/if}.</strong>
				Now paste it into any AI chat and reply <strong>go</strong> (or answer its questions). When it replies with a JSON block, paste that final reply in
				<a href="#import" class="inline-flex min-h-11 items-center font-medium text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-200">Step 2 below</a>.
				{#if !copiedCurrent}You changed the language above, so copy again to include the new one.{/if}
			</p>
		</div>
	{/if}

	<section id="build-with-ai" aria-labelledby="build-with-ai-heading" class="mt-10 scroll-mt-32">
		<h2 id="build-with-ai-heading" class="text-2xl font-semibold">Step 1: Copy the prompt</h2>
		<div id="build-prompt" class="scroll-mt-32">
			<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
				The prompt tells the AI to ask a few questions, then reply with one JSON block. It never asks for your files.
			</p>
			<div class="mt-4">
				<Label for="catalog-track" class="leading-5 font-medium">Which language is this lesson for?</Label>
				<Select.Root type="single" value={selectedTrack} onValueChange={(v) => (selectedTrack = v)} items={[...data.tracks.map((t) => ({ value: t.id, label: t.title + ' (' + t.id + ') — ' + trackLessonCount(t.id, data.catalogLessons) + ' lessons' })), { value: NEW_TRACK_SELECTION, label: 'A new language (not listed yet)' }]}>
					<Select.Trigger id="catalog-track" class="mt-1 min-h-11 w-full border-neutral-300 bg-white px-3 py-2 font-medium dark:border-input dark:bg-pine-800 sm:w-96">
						<Select.Value placeholder="Choose a language (optional)" />
					</Select.Trigger>
					<Select.Content>
						{#each data.tracks as t (t.id)}<Select.Item value={t.id} label={t.title + ' (' + t.id + ') — ' + trackLessonCount(t.id, data.catalogLessons) + ' lessons'} class="min-h-11">{t.title} ({t.id}) — {trackLessonCount(t.id, data.catalogLessons)} lessons</Select.Item>{/each}
						<Select.Item value={NEW_TRACK_SELECTION} label="A new language (not listed yet)" class="min-h-11">A new language (not listed yet)</Select.Item>
					</Select.Content>
				</Select.Root>
				<p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
					{#if selectedTrack === NEW_TRACK_SELECTION}
						New language: the copied prompt will say this track is brand-new, so the AI starts it from scratch.
					{:else if selectedTrackTitle}
						{selectedTrackTitle} selected: your existing {selectedTrackTitle} lessons will be attached to the copied prompt so the AI continues from them instead of guessing.
					{:else}
						Optional: pick the language your lesson belongs to so the AI sees your existing lessons and continues from them. Leave unchosen to copy the plain prompt.
					{/if}
				</p>
			</div>
			<div class="mt-4 flex flex-wrap items-center gap-3">
				<Button
					type="button"
					variant="default"
					onclick={() => void copyPrompt()}
					class="min-h-12 rounded-md px-6 py-2 text-base font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
				>
					{#if copiedCurrent}
						<CheckIcon class="size-5" aria-hidden="true" />Copied — copy again
					{:else}
						Copy prompt for your AI chat
					{/if}
				</Button>
				<Button
					type="button"
					variant="outline"
					onclick={() => void openPrompt()}
					class="min-h-11 rounded-md border border-neutral-300 px-4 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
				>
					View prompt
				</Button>
			</div>
			<p class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-600 dark:text-neutral-400">
				<a
					href="/prompts/build-stepwise-pack.md"
					download
					class="inline-flex min-h-11 items-center font-medium text-emerald-800 underline hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
				>
					Download prompt (.md)
				</a>
				<a
					href="/build-curriculum-skill.md"
					download
					class="inline-flex min-h-11 items-center font-medium text-emerald-800 underline hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
				>
					Download skill for a coding agent (.md)
				</a>
			</p>
			{#if promptError}
				<div class="mt-2 flex flex-wrap items-center gap-3">
					<p role="alert" class="text-sm text-red-700 dark:text-red-300">The prompt could not be loaded from this site.</p>
					<Button
						type="button"
						variant="outline"
						onclick={() => void loadPrompt()}
						class="min-h-11 rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
					>
						Retry
					</Button>
				</div>
			{/if}
			<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
				In the AI chat, reply <strong>go</strong> to accept its recommendations, or answer its questions. If it shows a plan for a new language, approve it. Paste its <strong>final</strong> reply (the one with the JSON block) in Step 2 below — its first questions-only reply will not import. A track is one language course; a module is a section of lessons inside it.
			</p>
			<p class="mt-3 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
				Not sure which step type to ask for?
				<a href="/lesson-types" class="inline-flex min-h-11 items-center rounded-md px-1 font-medium text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">See every lesson type with live examples</a>.
			</p>
		</div>
	</section>

	<section id="import" aria-labelledby="import-heading" class="mt-12 scroll-mt-32">
		<h2 id="import-heading" class="text-2xl font-semibold">Step 2: Paste the reply</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Paste the final reply only. Import checks the reply and saves the lessons in this browser — no companion needed. A zip download is there only if you want the files in a repo clone.
		</p>
		<div class="mt-4">
			<CurriculumImport
				tracks={data.tracks}
				modulesByTrack={data.modulesByTrack}
				catalogLessons={data.catalogLessons}
				heading=""
			/>
		</div>
	</section>

	<section id="downloads" aria-labelledby="downloads-heading" class="mt-12 scroll-mt-32">
		<h2 id="downloads-heading" class="text-2xl font-semibold">Downloads and checks (for developers)</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			What you can add: new lessons in any track, a whole new module, or a whole new language track. Run <code class="font-mono">bun run content:check</code> in a clone to prove code samples compile.
		</p>

		<h3 class="mt-8 text-lg font-semibold">Check your lessons</h3>
		<Collapsible.Root class="mt-3">
			<Collapsible.Trigger class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Clone path: compile proof<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Collapsible.Trigger>
			<Collapsible.Content class="mt-3">
				<p class="leading-relaxed text-neutral-600 dark:text-neutral-400">
					Clone the repo and run <code class="font-mono">bun install</code> there. Run <code class="font-mono">bun run content:import &lt;file.json&gt;</code> to write a reply file into <code class="font-mono">./content</code>, or copy loose files into <code class="font-mono">content/&lt;track&gt;/</code> yourself. Copy the whole track folder into a fresh snapshot folder, then run the scoped check and the full check. On Linux or macOS:
				</p>
				<CommandBlock title="Linux and macOS" code={CMD_SCOPED_UNIX} lines={scopedUnixLines.current} />
				<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Then run <code class="font-mono">bun run content:check -- /tmp/stepwise-scoped</code>, then the full <code class="font-mono">bun run content:check</code>. On Windows PowerShell:</p>
				<CommandBlock title="Windows PowerShell" code={CMD_SCOPED_PS} lines={scopedPsLines.current} />
				<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Then run <code class="font-mono">bun run content:check -- "$env:TEMP\stepwise-scoped"</code>, then the full <code class="font-mono">bun run content:check</code>. Do not trim any track.json module list in the snapshot. Paste any FAIL or WARN lines back to the AI, let it reissue the reply, then run the import and checks again.</p>
			</Collapsible.Content>
		</Collapsible.Root>
		<Collapsible.Root class="mt-3">
			<Collapsible.Trigger class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">No-clone path: import only<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Collapsible.Trigger>
			<Collapsible.Content class="mt-2">
				<p class="leading-relaxed text-neutral-600 dark:text-neutral-400">Without a clone, import here checks structure only. No compile proof. No sequence check. Use the clone path when you need compile proof.</p>
			</Collapsible.Content>
		</Collapsible.Root>

		{#if data.packTree}
			<Collapsible.Root class="mt-4">
				<Collapsible.Trigger class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Example files from a track<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Collapsible.Trigger>
				<Collapsible.Content class="mt-3">
					<p class="leading-relaxed text-neutral-600 dark:text-neutral-400">Real files in this repo: content/{data.packTree.trackId}.</p>
					{#if data.packTree.moduleTotal > data.packTree.modules.length}<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Showing first {data.packTree.modules.length} of {data.packTree.moduleTotal} modules.</p>{/if}
					{#if data.packTree.lessonTotal !== null && data.packTree.modules[0] && data.packTree.lessonTotal > data.packTree.modules[0].lessons.length}<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Showing first {data.packTree.modules[0].lessons.length} of {data.packTree.lessonTotal} lessons in the first module.</p>{/if}
					<div class="mt-2 rounded-xl border border-neutral-200 bg-white p-2 dark:border-pine-800 dark:bg-pine-900">
						<Tree elements={data.packTree.elements} initialExpandedItems={data.packTree.expandedIds}>
							<Folder class="min-h-11 px-2" element="content" value="content">
								<Folder class="min-h-11 px-2" element={data.packTree.trackId} value={`content/${data.packTree.trackId}`}>
									{#if data.packTree.trackFile}<File class="min-h-11 px-2" value={data.packTree.trackFile.id}>{data.packTree.trackFile.name}</File>{/if}
									<Folder class="min-h-11 px-2" element="modules" value={`content/${data.packTree.trackId}/modules`}>
										{#each data.packTree.modules as mod (mod.id)}
											<Folder class="min-h-11 px-2" element={mod.folder} value={mod.id}>
												{#if mod.moduleFile}<File class="min-h-11 px-2" value={mod.moduleFile.id}>{mod.moduleFile.name}</File>{/if}
												{#if mod.lessonsFolder}
													<Folder class="min-h-11 px-2" element="lessons" value={mod.lessonsFolder.id}>
														{#each mod.lessons as lesson (lesson.id)}<File class="min-h-11 px-2" value={lesson.id}>{lesson.name}</File>{/each}
													</Folder>
												{/if}
											</Folder>
										{/each}
									</Folder>
								</Folder>
							</Folder>
						</Tree>
					</div>
				</Collapsible.Content>
			</Collapsible.Root>
		{/if}

		<div class="mt-6 flex flex-col gap-4">
			<div class="rounded-xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="text-lg font-semibold">Stepwise companion (single file)</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Runs lesson code on your machine for a deployed copy of this site. Needs Bun. Run it. Copy the token it prints. Paste it into a lesson Companion section.</p>
					<h4 class="mt-4 font-medium">One-command install</h4>
					<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">This needs <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Bun</a> first.</p>
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Linux/macOS:</p>
					<CommandBlock title="Linux and macOS install" code={CMD_INSTALL_CURL} lines={curlLines.current} wrap />
					<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">Windows PowerShell:</p>
					<CommandBlock title="Windows PowerShell install" code={CMD_INSTALL_PS} lines={installPsLines.current} wrap />
					<Collapsible.Root bind:open={downloadsOpen} class="mt-4">
						<Collapsible.Trigger class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Installer notes and uninstall<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Collapsible.Trigger>
						<Collapsible.Content class="mt-2">
							<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">The curl and PowerShell installers print the pairing token at install time. On Linux and macOS the installer writes the config with mode 0600; on Windows it limits the config file to your user account with a restricted ACL. If you download stepwise-companion.mjs by hand instead, it prints the token on its first run.</p>
							<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Run it again any time. Re-running keeps your token.</p>
							<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">If your site origin says <code class="font-mono">origin-not-allowed</code>, add your site address to <code class="font-mono">allowedOrigins</code> in the config file, save, and restart the companion. Details are in <a href="/setup/run#companion" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Install details and troubleshooting</a> on the Run code page.</p>
							<h4 class="mt-4 font-medium">Uninstall the companion</h4>
							<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Stop the companion first. On Linux or macOS, delete the launcher at <code class="font-mono">~/.local/bin/stepwise-companion</code>, the bundle folder at <code class="font-mono">~/.local/share/stepwise</code>, and the config at <code class="font-mono">~/.config/stepwise/companion.json</code>. On Windows, delete the install folder the installer prints (it holds the bundle and the <code class="font-mono">stepwise-companion.cmd</code> launcher) and the config at <code class="font-mono">~/.config/stepwise/companion.json</code>, and remove that install folder from your user PATH.</p>
						</Collapsible.Content>
					</Collapsible.Root>
					<p class="mt-2 text-sm"><a href="/downloads/stepwise-companion.mjs" download class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Download stepwise-companion.mjs</a></p>
					<CommandBlock title="Run the companion" code={CMD_COMPANION_FILE} lines={companionFileLines.current} />
				</div>
			</div>
			<div class="rounded-xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="text-lg font-semibold">Build-curriculum skill</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Teaches any coding agent to build a new Stepwise track or lessons. Give it to your agent. Or use the prompt in <a href="#build-with-ai" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Step 1 above</a>.</p>
					<p class="mt-2 text-sm"><a href="/build-curriculum-skill.md" download class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Download build-curriculum-skill.md</a></p>
				</div>
			</div>
			<div class="rounded-xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="text-lg font-semibold">Bun</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Runs the companion file. Install it from <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">bun.sh</a>. Verify with the command below.</p>
					<CommandBlock title="Check Bun" code={CMD_BUN_VERSION} lines={bunVersionLines.current} />
				</div>
			</div>
			<div class="rounded-xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="text-lg font-semibold">Dart, Go, Rust, and Python toolchains</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Install the language you want to learn from its official page: <a href="https://dart.dev/get-dart" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Dart</a>, <a href="https://go.dev/doc/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Go</a>, or <a href="https://www.rust-lang.org/tools/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Rust</a>, or <a href="https://www.python.org/downloads/" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Python</a>. Then run its verify command.</p>
					<CommandBlock title="Check toolchains" code={CMD_VERIFY_ALL} lines={verifyAllLines.current} />
					<p class="mt-2 text-sm text-neutral-500 dark:text-neutral-400">A version line from the one you installed means it is ready. Full notes are in <a href="/setup/run#toolchains" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Install a language toolchain</a> on the Run code page.</p>
				</div>
			</div>
		</div>
	</section>
</main>

<div class="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 bg-white/95 backdrop-blur md:hidden dark:border-pine-800 dark:bg-pine-950/95" role="region" aria-label="Next step">
	<div class="mx-auto flex w-full max-w-4xl items-center gap-3 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
		{#if copiedTrack !== null}
			<a href="#import" class="inline-flex min-h-12 flex-1 items-center justify-center rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">Step 2: paste the AI reply</a>
		{:else}
			<Button type="button" variant="default" onclick={() => void copyPrompt()} class="min-h-12 flex-1 rounded-md px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">Copy prompt for your AI chat</Button>
		{/if}
	</div>
</div>

<Dialog.Root bind:open={promptOpen}>
	<Dialog.Content class="sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title>Lesson-building prompt</Dialog.Title>
			<Dialog.Description>
				Paste this into any AI chat or coding agent. Answer its questions there, then paste its reply below.
			</Dialog.Description>
		</Dialog.Header>
		{#if promptError}
			<p role="alert" class="text-sm text-red-700 dark:text-red-300">The prompt could not be loaded from this site.</p>
		{:else}
			<pre class="max-h-[60vh] overflow-auto rounded-md border border-neutral-200 bg-white p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap dark:border-pine-800 dark:bg-pine-900">{copyText || 'Loading the prompt...'}</pre>
		{/if}
		<Dialog.Footer>
			<Button
				type="button"
				variant="default"
				onclick={() => void copyPrompt()}
				class="min-h-11 rounded-md px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
			>
				Copy prompt
			</Button>
			<a
				href="/prompts/build-stepwise-pack.md"
				download
				class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-4 py-2 font-medium hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
			>
				Download prompt
			</a>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
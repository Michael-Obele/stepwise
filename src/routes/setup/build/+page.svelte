<script lang="ts">
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import { File, Folder, Tree } from '#lib/components/magic/file-tree/index.js';
	import { onMount } from 'svelte';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import * as Collapsible from '#lib/components/ui/collapsible/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { useHighlightedCode } from '#lib/components/hooks/use-highlighted-code.svelte.js';
	import type { PageProps } from './$types';
	import { CMD_BUN_VERSION, CMD_COMPANION_FILE, CMD_INSTALL_CURL, CMD_INSTALL_PS } from '#lib/components/setup/commands.js';
	import CommandBlock from '#lib/components/setup/CommandBlock.svelte';
	import SetupSubnav from '../SetupSubnav.svelte';

	let { data }: PageProps = $props();
	const BUILD_SECTIONS = [
		{ id: 'build-with-ai', label: 'Build with AI' },
		{ id: 'import', label: 'Import' },
		{ id: 'downloads', label: 'Downloads' }
	];

	// Single source of truth: static/prompts/build-stepwise-pack.md, served at
	// /prompts/build-stepwise-pack.md. The preview box and the copy button both
	// use this fetched text, so the setup page can never drift from the file.
	let buildPrompt = $state('');
	let promptError = $state(false);
	let promptPromise: Promise<string> | undefined;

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

	let promptBox = $state<HTMLTextAreaElement | null>(null);
	let promptCopied = $state(false);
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

	async function copyPrompt(): Promise<void> {
		try {
			const text = await loadPrompt();
			if (!text) {
				promptError = true;
				promptCopied = false;
				return;
			}
			await navigator.clipboard.writeText(text);
			promptCopied = true;
		} catch {
			promptCopied = false;
			if (promptBox) {
				promptBox.focus();
				promptBox.select();
			}
		}
	}
</script>

<svelte:head>
	<title>Build your own lessons: Stepwise</title>
	<meta
		name="description"
		content="Ask any AI for a Stepwise lesson pack, paste it in the dashboard, import it, and download the prompt, skill, companion, and track files."
	/>
</svelte:head>

<SetupSubnav sections={BUILD_SECTIONS} label="Build sections" />

<main id="build-ai" class="mx-auto w-full max-w-3xl scroll-mt-32 px-4 pt-6 pb-10">
	<a href="/setup" class="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"><ArrowLeft class="size-4" aria-hidden="true" />All setup</a>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Build your own lessons</h1>
	<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Ask any AI for a lesson JSON. Paste it in the dashboard. The app updates the module file for you (a new module also updates track.json). In a clone, the checker proves the code compiles.</p>

	<section id="build-with-ai" aria-labelledby="build-with-ai-heading" class="mt-12 scroll-mt-32">
		<h2 id="build-with-ai-heading" class="text-2xl font-semibold">Build lessons with any AI</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Give any AI this contract. It drafts lesson files. Check them on your machine. Import the pack on your
			<a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard</a>.
			Everything stays local. Import writes only into a local content folder.
		</p>
		<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">Not sure which step type to ask for? <a href="/lesson-types" class="inline-flex min-h-11 items-center rounded-md px-1 font-medium text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">See every lesson type with live examples</a>.</p>
		<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>Copy or download the prompt below (or download the skill file). Paste it into any web chat or coding agent. The prompt asks its questions first (mode, language, scope, level, amount, new-language setup, anything not to assume). For existing tracks, paste your current track and module files (downloads below) so replacements match. Each question has a recommendation. The prompt then proposes a plan for your approval. Only then does it generate files.</li>
			<li>The AI returns one pack file in a labelled block headed <code class="font-mono">FILE: stepwise-pack.json</code>. Save the block complete as <code class="font-mono">stepwise-pack.json</code> anywhere (for example in Downloads). Pick that one file in the <a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard import section</a>; the companion writes the expanded track, module, and lesson files. With a clone, <code class="font-mono">bun run content:import &lt;pack-file&gt;</code> writes them into <code class="font-mono">./content</code> instead. Loose JSON files import the same way.</li>
			<li>Check the pack by one of the two paths below. Then import it on the <a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard import section</a> or keep it in your local copy.</li>
			<li>On the clone path, paste any FAIL or WARN lines back to the AI. It reissues a complete corrected pack. Run <code class="font-mono">bun run content:import &lt;pack-file&gt;</code> again, re-run the checks, then reload your local copy. New lessons appear there.</li>
		</ol>

		<h3 class="mt-6 text-lg font-semibold">Clone path: compile proof</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Clone the repo and run <code class="font-mono">bun install</code> there. Run <code class="font-mono">bun run content:import &lt;pack-file&gt;</code> to expand a pack into <code class="font-mono">./content</code>, or copy loose files into <code class="font-mono">content/&lt;track&gt;/</code> yourself. Copy the whole track folder into a fresh snapshot folder. Then run the scoped check and the full check. On Linux or macOS:</p>
		<CommandBlock title="Linux and macOS" code={CMD_SCOPED_UNIX} lines={scopedUnixLines.current} />
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Then run <code class="font-mono">bun run content:check -- /tmp/stepwise-scoped</code>, then the full <code class="font-mono">bun run content:check</code>. On Windows PowerShell:</p>
		<CommandBlock title="Windows PowerShell" code={CMD_SCOPED_PS} lines={scopedPsLines.current} />
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Then run <code class="font-mono">bun run content:check -- "$env:TEMP\stepwise-scoped"</code>, then the full <code class="font-mono">bun run content:check</code>. Do not trim any track.json module list in the snapshot.</p>

		<h3 class="mt-6 text-lg font-semibold">No-clone path: import only</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Without a clone, dashboard import checks structure and schema only. No compile proof. No sequence check. Use the clone path above when you need compile proof.</p>

		<h3 class="mt-6 text-lg font-semibold">Your current pack files</h3>
		<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">The chat AI may ask for your current track.json and latest module.json (existing-track modes). Download them here and paste the contents into the chat.</p>
		<Collapsible.Root class="mt-3">
			<Collapsible.Trigger class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Track and module downloads<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Collapsible.Trigger>
			<Collapsible.Content class="mt-2">
				{#each data.packTracks as packTrack (packTrack.id)}
					<p class="mt-4 font-medium">{packTrack.title}</p>
					<ul class="mt-1 list-none space-y-1 pl-0">
						<li><a href="/content-files/{packTrack.id}/track.json" download class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">track.json</a></li>
						{#each packTrack.modules as packModule (packModule.id)}
							<li><a href="/content-files/{packTrack.id}/modules/{packModule.id}/module.json" download class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">module.json ({packModule.id} · {packModule.title})</a></li>
						{/each}
					</ul>
				{/each}
			</Collapsible.Content>
		</Collapsible.Root>
		<Collapsible.Root class="mt-4">
			<Collapsible.Trigger class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Modes and shipped tracks<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Collapsible.Trigger>
			<Collapsible.Content class="mt-3">
				<ul class="list-disc space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
					<li>Stepwise ships complete Dart, Go, and Rust tracks today. The home page counts lessons from the content files.</li>
					<li>Five modes: (A) new language track, (B) new modules in an existing track, (C) deep-dive lesson in an existing module, (D) exam lesson, (E) mini-game lesson.</li>
					<li>A deep-dive lesson imports with its updated module file. It lands in the module and concept chain you named.</li>
					<li>An exam lesson is timed. Feedback stays hidden until you submit. The score counts your first attempt on each graded step. Passing finishes the lesson. Mini-games are exam lessons from trace steps (trace race), ordering steps (reorder race), or bug-spotting steps (bug hunt).</li>
					<li>A generated pack can add a track for any language today.</li>
					<li>Code steps run only once a maintainer adds a runner profile for that toolchain in the app code. Until then the track imports, reading and quiz steps work, and run steps say no runner yet.</li>
				</ul>
			</Collapsible.Content>
		</Collapsible.Root>
		<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
			In a repo clone with a coding agent, use the portable skill instead. Same contract, plus the exact checker workflow:
			<a href="/build-curriculum-skill.md" download class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">build-curriculum-skill.md</a>
		</p>

		<h3 class="mt-6 text-lg font-semibold">Copyable prompt for any AI</h3>
		<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Paste the prompt into any AI chat. Answer its questions there. The AI ends with a USER CHECKLIST: save each labelled block, run the checks on your machine, paste any FAIL or WARN lines back. If copy fails, the box is selected so you can copy it by hand.</p>
		<Label for="build-prompt" class="sr-only">Prompt for building a Stepwise curriculum pack</Label>
		<Textarea
			id="build-prompt"
			bind:ref={promptBox}
			readonly
			rows={14}
			value={buildPrompt}
			placeholder={promptError ? '' : 'Loading the prompt...'}
			class="field-sizing-fixed mt-3 w-full rounded-md border-neutral-300 bg-white p-4 font-mono text-xs leading-relaxed focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-pine-900 dark:text-neutral-100 md:text-xs"
		/>
		{#if promptError}
			<div class="mt-2 flex flex-wrap items-center gap-3">
				<p role="alert" class="text-sm text-red-700 dark:text-red-300">The prompt could not be loaded from this site.</p>
				<Button type="button" variant="outline" onclick={() => void loadPrompt()} class="min-h-11 rounded-md border-neutral-300 px-3 py-2 text-sm font-medium hover:bg-transparent hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input dark:bg-transparent dark:hover:bg-transparent dark:hover:text-inherit">Retry</Button>
			</div>
		{/if}
		<div class="mt-2 flex flex-wrap items-center gap-3">
			<Button variant="default"
				type="button"
				onclick={() => void copyPrompt()}
				class="min-h-11 rounded-md bg-neutral-900 px-4 py-2 font-medium text-white hover:bg-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-100"
			>Copy prompt</Button>
			<a href="/prompts/build-stepwise-pack.md" download class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Download prompt</a>
			{#if promptCopied}<p class="text-sm text-emerald-800 dark:text-emerald-300" aria-live="polite">Prompt copied. Paste it into any AI chat or coding agent.</p>{/if}
		</div>
	</section>

	<section id="import" aria-labelledby="import-heading" class="mt-12 scroll-mt-32">
		<h2 id="import-heading" class="text-2xl font-semibold">Add a language or new lessons</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">No clone needed:</p>
		<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>Copy the prompt or download the skill from <a href="#build-with-ai" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Build lessons with any AI</a>. Give it to any AI chat or coding agent.</li>
			<li>The AI returns one pack file (<code class="font-mono">stepwise-pack.json</code>). It expands to track, module, and lesson JSON files (plus a README for a new language). Loose JSON files import directly too.</li>
			<li>Open the <a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard import section</a>. Pair the companion. Upload the one pack file or the loose files. You can also paste pack text in the dashboard paste box. With a clone, <code class="font-mono">bun run content:import &lt;pack-file&gt;</code> writes into <code class="font-mono">./content</code> instead. Run the companion from the folder the app reads, or set <code class="font-mono">STEPWISE_CONTENT_ROOT</code> to its content folder. Then imports land where the app reads. Files are written only into a local content folder on your machine.</li>
			<li>Single and exam lessons import the same way. Include the updated module.json in the pack so the app registers the lesson. Or paste one lesson JSON in the paste box and pick its track or module. The app updates module.json for you. Use the Module picker to pin a lesson to a module when Auto cannot tell. Or choose Add new module and paste a module JSON with full lesson objects to add a whole module.</li>
			<li>Reload the app. Custom packs appear at once in a local copy. A deployed copy needs a rebuild and redeploy by whoever runs it first.</li>
		</ol>
		{#if data.packTree}
			<Collapsible.Root class="mt-4">
				<Collapsible.Trigger class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Example files from a track<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Collapsible.Trigger>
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
		<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">Dashboard import checks structure and schema only. No compile proof. No sequence check. Run <code class="font-mono">bun run content:check</code> in a local copy for compile proof.</p>
	</section>

	<section id="downloads" aria-labelledby="downloads-heading" class="mt-12 scroll-mt-32">
		<h2 id="downloads-heading" class="text-2xl font-semibold">Downloads</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">The companion and the skill are single files. The rest go to official installers.</p>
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
						<Collapsible.Trigger class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Installer notes and uninstall<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Collapsible.Trigger>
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
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Teaches any coding agent to build a new Stepwise track or lessons. Give it to your agent. Or use the copyable prompt in <a href="#build-with-ai" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Build lessons with any AI</a> above.</p>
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

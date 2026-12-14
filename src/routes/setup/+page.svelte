<script lang="ts">
	import { cn } from '#lib/utils.js';
	import { File, Folder, Tree } from '#lib/components/magic/file-tree/index.js';
	import { onMount, tick } from 'svelte';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import * as Accordion from '#lib/components/ui/accordion/index.js';
	import * as Collapsible from '#lib/components/ui/collapsible/index.js';
	import * as CodeBlock from '#lib/components/ui/code-block/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { useHighlightedCode } from '#lib/components/hooks/use-highlighted-code.svelte.js';
	import type { HighlightedLine } from '#lib/components/hooks/highlighter.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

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
		void applyHashToSetup();
		const onHash = () => void applyHashToSetup();
		window.addEventListener('hashchange', onHash);
		return () => window.removeEventListener('hashchange', onHash);
	});

	let promptBox = $state<HTMLTextAreaElement | null>(null);
	let promptCopied = $state(false);
	// Shell commands shown in CodeBlock blocks. The text is exact, line by line.
	const CMD_BUN_VERSION = 'bun --version';
	const CMD_CLONE =
		'git clone https://github.com/Michael-Obele/stepwise.git\ncd stepwise\nbun install';
	const CMD_RUN_DEV = 'bun run dev --port 5200 --host 127.0.0.1';
	const CMD_RUN_DEV_FREE = 'bun run dev --port 5201 --host 127.0.0.1';
	const CMD_DART = 'dart --version';
	const CMD_GO = 'go version';
	const CMD_CARGO = 'cargo --version';
	const CMD_PYTHON = 'python3 --version';
	const CMD_VERIFY_ALL = 'dart --version\ngo version\ncargo --version\npython3 --version';
	const CMD_INSTALL_CURL =
		'curl -fsSL https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.sh | sh';
	const CMD_INSTALL_PS =
		'irm https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.ps1 | iex';
	const CMD_COMPANION_CMD = 'stepwise-companion';
	const CMD_COMPANION_FILE = 'bun stepwise-companion.mjs';
	const CMD_SCOPED_UNIX =
		'mkdir -p /tmp/stepwise-scoped\ncp -R content/<track> /tmp/stepwise-scoped/';
	const CMD_SCOPED_PS = [
		'New-Item -ItemType Directory -Force "$env:TEMP\\stepwise-scoped" | Out-Null',
		'Copy-Item -Recurse content\\<track> "$env:TEMP\\stepwise-scoped\\"'
	].join('\n');

	const bunVersionLines = useHighlightedCode(() => CMD_BUN_VERSION, () => 'bash');
	const cloneLines = useHighlightedCode(() => CMD_CLONE, () => 'bash');
	const runDevLines = useHighlightedCode(() => CMD_RUN_DEV, () => 'bash');
	const runDevFreeLines = useHighlightedCode(() => CMD_RUN_DEV_FREE, () => 'bash');
	const dartLines = useHighlightedCode(() => CMD_DART, () => 'bash');
	const goLines = useHighlightedCode(() => CMD_GO, () => 'bash');
	const cargoLines = useHighlightedCode(() => CMD_CARGO, () => 'bash');
	const pythonLines = useHighlightedCode(() => CMD_PYTHON, () => 'bash');
	const verifyAllLines = useHighlightedCode(() => CMD_VERIFY_ALL, () => 'bash');
	const curlLines = useHighlightedCode(() => CMD_INSTALL_CURL, () => 'bash');
	const installPsLines = useHighlightedCode(() => CMD_INSTALL_PS, () => 'bash');
	const companionCmdLines = useHighlightedCode(() => CMD_COMPANION_CMD, () => 'bash');
	const companionFileLines = useHighlightedCode(() => CMD_COMPANION_FILE, () => 'bash');
	const scopedUnixLines = useHighlightedCode(() => CMD_SCOPED_UNIX, () => 'bash');
	const scopedPsLines = useHighlightedCode(() => CMD_SCOPED_PS, () => 'bash');

	// Part 2 has three ways to run code. Tabs switch the panel; hash deep links
	// pick the panel first, then scroll to the target inside it.
	type PathTab = 'companion' | 'local' | 'manual';
	let activePath = $state<PathTab>('companion');
	const PATH_BY_HASH: Record<string, PathTab> = {
		install: 'companion',
		companion: 'companion',
		clone: 'local',
		run: 'local',
		'run-code': 'local',
		manual: 'manual'
	};
	let toolchainOpen = $state<string[]>([]);
	let troubleOpen = $state<string[]>([]);
	let downloadsOpen = $state(false);
	const TOOLCHAIN_BY_HASH: Record<string, string> = {
		'toolchain-dart': 'dart',
		'toolchain-go': 'go',
		'toolchain-rust': 'rust',
		'toolchain-python': 'python'
	};

	// The reachable item id includes "the"; accept the shorter spelling too.
	const HASH_ALIASES: Record<string, string> = {
		'trouble-companion-is-not-reachable': 'trouble-the-companion-is-not-reachable'
	};

	async function applyHashToSetup(): Promise<void> {
		const rawHash = window.location.hash.replace(/^#/, '');
		const hash = HASH_ALIASES[rawHash] ?? rawHash;
		if (!hash) return;
		const path = PATH_BY_HASH[hash];
		if (path) activePath = path;
		const toolchain = TOOLCHAIN_BY_HASH[hash];
		if (toolchain && !toolchainOpen.includes(toolchain)) {
			toolchainOpen = [...toolchainOpen, toolchain];
		}
		if (hash.startsWith('trouble-') && !troubleOpen.includes(hash)) {
			troubleOpen = [...troubleOpen, hash];
		}
		await tick();
		const scroll = () =>
			document.getElementById(hash)?.scrollIntoView({ block: 'start', behavior: 'instant' });
		requestAnimationFrame(() => requestAnimationFrame(scroll));
		// Font swap can grow text above the target after the first scroll.
		// Scroll once more when fonts settle, if the hash is still this one.
		const currentHash = () => {
			const raw = window.location.hash.replace(/^#/, '');
			return HASH_ALIASES[raw] ?? raw;
		};
		if (document.fonts) {
			void document.fonts.ready.then(() => {
				if (currentHash() === hash) scroll();
			});
		}
	}

	// Setup subnav scroll-spy. The sticky SiteNav is 56px (top-14 offset
	// below) plus this subnav row (py-2 around min-h-11 links, about 61px),
	// so the 1px activation line sits at 120-121px, just under both bars.
	// Active pill pairs with aria-current="true" (never colour alone);
	// light emerald-800 on emerald-50 is 7.29:1, dark emerald-200 on
	// pine-800 #1d3a2f is 9.64:1.
	const SETUP_SECTION_IDS = [
		'start',
		'setup-code',
		'toolchains',
		'build-with-ai',
		'progress',
		'troubleshooting'
	];
	const SETUP_ACTIVE_PILL =
		'rounded-md bg-emerald-50 font-medium text-emerald-800 hover:bg-emerald-50 hover:text-emerald-800 dark:bg-pine-800 dark:text-emerald-200 dark:hover:bg-pine-800 dark:hover:text-emerald-200';
	let activeSetupSection = $state<string | null>(null);

	$effect(() => {
		const initial = window.location.hash.replace(/^#/, '');
		activeSetupSection = SETUP_SECTION_IDS.includes(initial) ? initial : null;
		const onEntries: IntersectionObserverCallback = (entries) => {
			// 1px activation line just under the sticky bars: only a
			// section crossing that line reports isIntersecting.
			// Exits are ignored, so the last active section stays
			// highlighted across gaps between sections. If several
			// intersect in one callback, the one with the greatest
			// top at or above the line (120px) wins, else the first.
			const intersecting = entries.filter((entry) => entry.isIntersecting);
			if (intersecting.length === 0) return;
			const byTopDesc = [...intersecting].sort(
				(a, b) => b.boundingClientRect.top - a.boundingClientRect.top
			);
			const winner =
				byTopDesc.find((entry) => entry.boundingClientRect.top <= 120) ?? intersecting[0];
			if (winner) activeSetupSection = winner.target.id;
		};
		// CSS calc inside rootMargin is not reliably accepted, so build
		// the 1px band (120..121px) in plain pixels from the current
		// viewport height, and recreate the observer on resize.
		let observer: IntersectionObserver | undefined;
		const start = () => {
			observer?.disconnect();
			const margin = `-120px 0px ${-(window.innerHeight - 120 - 1)}px 0px`;
			observer = new IntersectionObserver(onEntries, { rootMargin: margin, threshold: 0 });
			for (const id of SETUP_SECTION_IDS) {
				const el = document.getElementById(id);
				if (el) observer.observe(el);
			}
		};
		start();
		window.addEventListener('resize', start);
		return () => {
			window.removeEventListener('resize', start);
			observer?.disconnect();
		};
	});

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

{#snippet commandBlock(title: string, code: string, lines: HighlightedLine[], wrap = false)}
	<CodeBlock.Root class="mt-3 bg-paper dark:bg-pine-950">
		<CodeBlock.Header>
			<CodeBlock.Title>{title}</CodeBlock.Title>
			<CodeBlock.Actions>
				<CodeBlock.CopyButton
					value={code}
					aria-label={'Copy command for ' + title}
					class="min-h-11 min-w-11"
				/>
			</CodeBlock.Actions>
		</CodeBlock.Header>
		<CodeBlock.Content {wrap}>
			{#each lines as line, index (index)}
				<CodeBlock.Line code={line} />
			{/each}
		</CodeBlock.Content>
	</CodeBlock.Root>
{/snippet}

<svelte:head>
	<title>Set up Stepwise on your machine</title>
	<meta
		name="description"
		content="Install Bun, Dart, Go, Python, and Rust, run Stepwise locally, and choose how lesson code runs: app server, companion, or manual exercise folders."
	/>
</svelte:head>

<div
	class="sticky top-14 z-30 min-w-0 max-w-full border-b border-neutral-200 bg-white/80 backdrop-blur dark:border-pine-800 dark:bg-pine-950/80"
>
	<nav aria-label="Setup sections" class="mx-auto flex w-full max-w-3xl min-w-0 flex-nowrap items-center gap-1 overflow-x-auto px-4 py-2 md:flex-wrap md:overflow-visible">
		<a href="#start" aria-current={activeSetupSection === 'start' ? 'true' : undefined} onclick={() => (activeSetupSection = 'start')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeSetupSection === 'start' && SETUP_ACTIVE_PILL)}>Read a lesson</a>
		<a href="#setup-code" aria-current={activeSetupSection === 'setup-code' ? 'true' : undefined} onclick={() => (activeSetupSection = 'setup-code')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeSetupSection === 'setup-code' && SETUP_ACTIVE_PILL)}>Run code</a>
		<a href="#toolchains" aria-current={activeSetupSection === 'toolchains' ? 'true' : undefined} onclick={() => (activeSetupSection = 'toolchains')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeSetupSection === 'toolchains' && SETUP_ACTIVE_PILL)}>Toolchains</a>
		<a href="#build-with-ai" aria-current={activeSetupSection === 'build-with-ai' ? 'true' : undefined} onclick={() => (activeSetupSection = 'build-with-ai')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeSetupSection === 'build-with-ai' && SETUP_ACTIVE_PILL)}>Build with AI</a>
		<a href="#progress" aria-current={activeSetupSection === 'progress' ? 'true' : undefined} onclick={() => (activeSetupSection = 'progress')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeSetupSection === 'progress' && SETUP_ACTIVE_PILL)}>Progress</a>
		<a href="#troubleshooting" aria-current={activeSetupSection === 'troubleshooting' ? 'true' : undefined} onclick={() => (activeSetupSection = 'troubleshooting')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeSetupSection === 'troubleshooting' && SETUP_ACTIVE_PILL)}>Troubleshooting</a>
	</nav>
</div>

<main class="mx-auto w-full max-w-3xl px-4 py-10">
	<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Setup</p>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Set up Stepwise on your machine</h1>
	<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
		Your machine runs the code. Nothing reaches us. A deployed copy without the companion cannot run code steps. This page has three parts. You only need the part you came for.
	</p>
	<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">
		Install one toolchain: the language you want to learn first. Lessons that do not run code need no toolchain. <a href="#troubleshooting" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Troubleshooting</a> is at the end if something goes wrong.
	</p>
	<div class="mt-4 flex flex-wrap items-center gap-2">
		<span class="text-sm font-medium">Jump to:</span>
		<a href="#start" class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 text-sm font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500">Read a lesson</a>
		<a href="#setup-code" class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 text-sm font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500">Run code</a>
		<a href="#build-ai" class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 text-sm font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500">Build lessons</a>
	</div>

	<section id="start" aria-labelledby="read-heading" class="mt-12 scroll-mt-32">
		<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Part 1</p>
		<h2 id="read-heading" class="mt-2 text-2xl font-semibold">Read a lesson</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Start reading. Nothing to install. Say, show code, predict, quiz, fill, parsons, order, match, spotbug, trace, recall, diagram, and recap steps finish in the browser. Some have an optional Run button. Run steps need Part 2 to run code. Edit steps need Part 2 to check code. Without Part 2 you can still write an edit step and download its exercise folder.
		</p>
		<p class="mt-4">
			<a href="/#curriculum" class="inline-flex min-h-11 items-center rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900">Browse all lessons</a>
		</p>
	</section>

	<div id="setup-code" class="mt-16 scroll-mt-32 border-t border-neutral-200 pt-10 dark:border-pine-800">
		<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Part 2</p>
		<h2 id="setup-code-heading" class="mt-2 text-2xl font-semibold">Run code on your machine</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Pick one path. You only need one.</p>
		<Tabs.Root bind:value={activePath} class="mt-4">
			<Tabs.List class="h-auto w-full max-w-full flex-wrap items-stretch group-data-horizontal/tabs:h-auto">
				<Tabs.Trigger value="companion" class="h-auto min-h-11 flex-1 whitespace-normal">Companion</Tabs.Trigger>
				<Tabs.Trigger value="local" class="h-auto min-h-11 flex-1 whitespace-normal">Run the app locally</Tabs.Trigger>
				<Tabs.Trigger value="manual" class="h-auto min-h-11 flex-1 whitespace-normal">Manual exercise folders</Tabs.Trigger>
			</Tabs.List>
			<Tabs.Content value="companion">

	<section id="install" aria-labelledby="start-heading" class="mt-10 scroll-mt-32">
		<h2 id="start-heading" class="text-2xl font-semibold">No clone needed</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Learn in your browser. To run code, install Bun and one toolchain, run the companion, and pair it in a lesson. Three steps:
		</p>
		<h3 id="companion" class="mt-6 scroll-mt-32 font-medium">Quick start</h3>
		<ol class="mt-3 list-decimal space-y-3 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>
				<strong class="font-medium text-neutral-900 dark:text-neutral-100">Install.</strong> <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Install Bun</a>, then the one language you want to learn (<a href="#toolchains" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">toolchain steps</a> below). Then install the companion. Linux/macOS:
				{@render commandBlock('Linux and macOS install', CMD_INSTALL_CURL, curlLines.current, true)}
				<Collapsible.Root class="mt-3">
					<Collapsible.Trigger class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Windows PowerShell install</Collapsible.Trigger>
					<Collapsible.Content class="mt-2">
						{@render commandBlock('Windows PowerShell install', CMD_INSTALL_PS, installPsLines.current, true)}
					</Collapsible.Content>
				</Collapsible.Root>
				<p class="mt-2 text-sm">Or download <a href="/downloads/stepwise-companion.mjs" download class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">stepwise-companion.mjs</a> by hand.</p>
			</li>
			<li>
				<strong class="font-medium text-neutral-900 dark:text-neutral-100">Run it.</strong> After the installer, run <code class="font-mono text-sm">stepwise-companion</code> in any terminal. If you downloaded the file by hand, run the bun command instead. Leave the terminal open: it listens on this machine only (127.0.0.1) and prints a pairing token, a port (default 18923), and the config path. Copy the token.
				{@render commandBlock('Run the installed companion', CMD_COMPANION_CMD, companionCmdLines.current)}
				<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Downloaded the file by hand?</p>
				{@render commandBlock('Run the downloaded companion', CMD_COMPANION_FILE, companionFileLines.current)}
			</li>
			<li>
				<strong class="font-medium text-neutral-900 dark:text-neutral-100">Pair in a lesson.</strong> Open any Run or Check step and its Companion section. Paste the token (port 18923 unless your config differs), choose Save token, then Check connection. It should say reachable and list its profiles.
			</li>
		</ol>
		<p class="mt-3 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
			Keep the token on your machine. It is the only thing stopping other pages on your machine from asking the companion to run code. Progress stays in this browser. No account. Nothing uploaded.
		</p>
		<Collapsible.Root class="mt-6">
			<Collapsible.Trigger class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Use it from your phone (home network)</Collapsible.Trigger>
			<Collapsible.Content class="mt-3">
				<p class="leading-relaxed text-neutral-600 dark:text-neutral-400">Reading works on a phone with no setup. Code steps run on your computer. A phone cannot reach a loopback-only companion. It also cannot reach a home companion from a public https address. Serve Stepwise from your computer on your home network instead.</p>
				<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
					<li>On your computer, start the companion in LAN mode with <code class="font-mono">STEPWISE_COMPANION_HOST=0.0.0.0</code>. Linux/macOS: <code class="font-mono">STEPWISE_COMPANION_HOST=0.0.0.0 stepwise-companion</code>. Windows PowerShell: <code class="font-mono break-all">$env:STEPWISE_COMPANION_HOST="0.0.0.0"; stepwise-companion</code>. Startup prints LAN addresses such as <code class="font-mono">http://192.168.1.20:18923</code>.</li>
					<li>On the phone, on the same Wi-Fi, open the site and a code step. Open Companion.</li>
					<li>Set Companion address to the LAN address printed at startup (for example <code class="font-mono">192.168.1.20</code>, with no <code class="font-mono">http://</code> and no port). Paste the token. Choose Save token, then Check connection.</li>
					<li>If the origin is refused, LAN mode has no loopback allowance. Add the phone page origin to <code class="font-mono">allowedOrigins</code> in the config file. For example <code class="font-mono">"allowedOrigins": ["http://192.168.1.20:5200"]</code> with your real page address. Add your computer browser origin too if you use both (for example <code class="font-mono">http://127.0.0.1:5200</code>). Save, restart the companion, and check again.</li>
					<li>Use LAN mode only on a trusted home network. Anyone on it who has the token can run code on your computer. Stop the companion with Ctrl+C when done.</li>
				</ol>
			</Collapsible.Content>
		</Collapsible.Root>
		<Collapsible.Root class="mt-3">
			<Collapsible.Trigger class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Install details and troubleshooting</Collapsible.Trigger>
			<Collapsible.Content class="mt-3 space-y-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
				<p>First run creates <code class="font-mono">~/.config/stepwise/companion.json</code>. Later runs keep the token in that file. Each start prints the config path. In a repo clone, <code class="font-mono">bun run companion</code> does the same job.</p>
				<p>A page served from localhost needs no config edit. On a loopback bind with empty <code class="font-mono">allowedOrigins</code>, the companion accepts localhost, 127.0.0.1, and [::1]. If the app is not on localhost, add your site address to <code class="font-mono">allowedOrigins</code> in that file. For example <code class="font-mono">"allowedOrigins": ["https://your-site.example"]</code> with your real address. Save and restart the companion.</p>
				<p>To use another config file, set <code class="font-mono">STEPWISE_COMPANION_CONFIG</code> before starting. To send imports to another content folder, set <code class="font-mono">STEPWISE_CONTENT_ROOT</code> to that folder.</p>
				<p>The companion pill in the top navigation shows live state. You can also pair on the <a href="/dashboard" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard</a>. Re-running keeps your token. Uninstall steps are under <a href="#downloads" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Downloads</a>.</p>
			</Collapsible.Content>
		</Collapsible.Root>
	</section>
			</Tabs.Content>
			<Tabs.Content value="local">

	<section id="clone" aria-labelledby="clone-heading" class="mt-12 scroll-mt-32">
		<h2 id="clone-heading" class="text-2xl font-semibold">Run the whole app yourself (optional)</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Only if you want to serve Stepwise yourself, develop lessons against the checker, or add a runner profile. The Companion tab is enough to learn.</p>

		<h3 class="mt-6 font-medium">Install Bun</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Download the installer for your system from <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">bun.sh</a>,
			then check it works:
		</p>
		{@render commandBlock('Check Bun', CMD_BUN_VERSION, bunVersionLines.current)}
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Any recent Bun version works. The command prints a version number such as 1.4.5.</p>

		<h3 class="mt-6 font-medium">Clone the repo and install packages</h3>
		{@render commandBlock('Clone and install', CMD_CLONE, cloneLines.current)}
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
			You need Git for the clone step. If you do not have Git, download the repo as a ZIP from
			<a href="https://github.com/Michael-Obele/stepwise" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">github.com/Michael-Obele/stepwise</a>
			and unzip it.
		</p>
	</section>

	<section id="run" aria-labelledby="run-heading" class="mt-12 scroll-mt-32">
		<h2 id="run-heading" class="scroll-mt-32 text-2xl font-semibold">Run the app</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			In the repo folder, start the dev server and open the address it prints:
		</p>
		{@render commandBlock('Run the app', CMD_RUN_DEV, runDevLines.current)}
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
			Then open <a href="http://127.0.0.1:5200" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">http://127.0.0.1:5200</a>.
			Port 5200 is the port this project uses by default in its docs. If that port is busy, pick another one, for example 5201, and
			open that address instead. Keep the terminal running while you learn.
		</p>
	</section>

	<section id="run-code" aria-labelledby="run-code-heading" class="mt-12 scroll-mt-32">
		<h2 id="run-code-heading" class="scroll-mt-32 text-2xl font-semibold">Run code three ways</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			With a token saved, Run and Check try the companion first, then the app server. Manual folders (third path) work for edit steps only. You need only one path working.
		</p>

		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Some edit steps with starter code you cannot compile yet still have a working Run button: the lesson ships a demo main that prints the result.</p>

		<h3 class="mt-6 font-medium">Way 2: the app server, running locally</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			If no companion answers, the app server runs the code. It works only when this local dev server serves the page. No pairing step. The toolchain must be installed (see below).
		</p>
	</section>

			</Tabs.Content>
			<Tabs.Content value="manual">

	<section aria-labelledby="manual" class="mt-12 scroll-mt-32">
		<h2 id="manual" class="scroll-mt-32 text-2xl font-semibold">Way 3: manual exercise folders</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Edit steps can give you a downloadable folder: starter code, visible tests, and a README with the check
			command for that language (<code class="font-mono">dart test</code>, <code class="font-mono">go test ./...</code>, <code class="font-mono">cargo test</code>, or
			<code class="font-mono">python3 -m unittest discover -s . -p "test_*.py" -v</code>). Unzip, edit, run the check in the folder, then paste the
			result back as your own attested result. No server or companion needed. Just the toolchain.
		</p>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Stuck? Most steps have an AI help panel. It needs your own AI key. Set it once on the <a href="/dashboard#ai-settings" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard</a>.</p>
	</section>

			</Tabs.Content>
		</Tabs.Root>
	</div>

	<section id="toolchains" aria-labelledby="toolchains-heading" class="mt-12 scroll-mt-32">
		<h2 id="toolchains-heading" class="text-2xl font-semibold">Install a language toolchain</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Install at least one. Each link goes to the official install page. After installing, run the verify
			command in a new terminal. A version line means the tool is on your PATH.
		</p>

		<Accordion.Root type="multiple" bind:value={toolchainOpen} class="mt-6 rounded-2xl border border-neutral-200 dark:border-pine-800">
		<Accordion.Item value="dart" id="toolchain-dart" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">Dart install</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://dart.dev/get-dart" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dart.dev/get-dart</a>
					</p>
				{@render commandBlock('Dart check', CMD_DART, dartLines.current)}
				<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">Dart SDK version:</code>, for example Dart SDK version: 3.8.0 (stable) on your platform.</p>
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="go" id="toolchain-go" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">Go install</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://go.dev/doc/install" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">go.dev/doc/install</a>
					</p>
				{@render commandBlock('Go check', CMD_GO, goLines.current)}
				<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: <code class="font-mono">go version go1.25.x linux/amd64</code>. The last part changes with your system.</p>
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="rust" id="toolchain-rust" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">Rust install</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://www.rust-lang.org/tools/install" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">rust-lang.org/tools/install</a>
					</p>
				{@render commandBlock('Cargo check', CMD_CARGO, cargoLines.current)}
				<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">cargo</code>, for example cargo 1.89.0 (a1fdb2bdc 2025-06-15).</p>
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="python" id="toolchain-python" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">Python install</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://www.python.org/downloads/" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">www.python.org/downloads</a>
					</p>
				{@render commandBlock('Python check', CMD_PYTHON, pythonLines.current)}
				<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">Python</code> followed by a version number, for example Python 3.12.3.</p>
			</Accordion.Content>
		</Accordion.Item>
		</Accordion.Root>
	</section>

	<div id="build-ai" class="mt-16 scroll-mt-32 border-t border-neutral-200 pt-10 dark:border-pine-800">
		<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Part 3</p>
		<h2 id="build-own-heading" class="mt-2 text-2xl font-semibold">Build your own lessons</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Ask any AI for a lesson JSON. Paste it in the dashboard. The app updates the module file for you (a new module also updates track.json). In a clone, the checker proves the code compiles.</p>
	</div>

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

		<h3 class="mt-6 font-medium">Clone path: compile proof</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Clone the repo and run <code class="font-mono">bun install</code> there. Run <code class="font-mono">bun run content:import &lt;pack-file&gt;</code> to expand a pack into <code class="font-mono">./content</code>, or copy loose files into <code class="font-mono">content/&lt;track&gt;/</code> yourself. Copy the whole track folder into a fresh snapshot folder. Then run the scoped check and the full check. On Linux or macOS:</p>
		{@render commandBlock('Linux and macOS', CMD_SCOPED_UNIX, scopedUnixLines.current)}
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Then run <code class="font-mono">bun run content:check -- /tmp/stepwise-scoped</code>, then the full <code class="font-mono">bun run content:check</code>. On Windows PowerShell:</p>
		{@render commandBlock('Windows PowerShell', CMD_SCOPED_PS, scopedPsLines.current)}
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Then run <code class="font-mono">bun run content:check -- "$env:TEMP\stepwise-scoped"</code>, then the full <code class="font-mono">bun run content:check</code>. Do not trim any track.json module list in the snapshot.</p>

		<h3 class="mt-6 font-medium">No-clone path: import only</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Without a clone, dashboard import checks structure and schema only. No compile proof. No sequence check. Use the clone path above when you need compile proof.</p>

		<h3 class="mt-6 font-medium">Your current pack files</h3>
		<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">The chat AI may ask for your current track.json and latest module.json (existing-track modes). Download them here and paste the contents into the chat.</p>
		<Collapsible.Root class="mt-3">
			<Collapsible.Trigger class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Track and module downloads</Collapsible.Trigger>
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
			<Collapsible.Trigger class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Modes and shipped tracks</Collapsible.Trigger>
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

		<h3 class="mt-6 font-medium">Copyable prompt for any AI</h3>
		<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Paste the prompt into any AI chat. Answer its questions there. The AI ends with a USER CHECKLIST: save each labelled block, run the checks on your machine, paste any FAIL or WARN lines back. If copy fails, the box is selected so you can copy it by hand.</p>
		<Label for="build-prompt" class="sr-only">Prompt for building a Stepwise curriculum pack</Label>
		<Textarea
			id="build-prompt"
			bind:ref={promptBox}
			readonly
			rows={14}
			value={buildPrompt}
			placeholder={promptError ? '' : 'Loading the prompt...'}
			class="field-sizing-fixed mt-3 w-full rounded-xl border-neutral-300 bg-white p-4 font-mono text-xs leading-relaxed focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900 dark:text-neutral-100 md:text-xs"
		/>
		{#if promptError}
			<div class="mt-2 flex flex-wrap items-center gap-3">
				<p role="alert" class="text-sm text-red-700 dark:text-red-300">The prompt could not be loaded from this site.</p>
				<Button type="button" variant="outline" onclick={() => void loadPrompt()} class="min-h-11 rounded-lg border-neutral-300 px-3 py-2 text-sm font-medium hover:bg-transparent hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-transparent dark:hover:bg-transparent dark:hover:text-inherit">Retry</Button>
			</div>
		{/if}
		<div class="mt-2 flex flex-wrap items-center gap-3">
			<Button variant="default"
				type="button"
				onclick={() => void copyPrompt()}
				class="min-h-11 rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white hover:bg-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-100"
			>Copy prompt</Button>
			<a href="/prompts/build-stepwise-pack.md" download class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Download prompt</a>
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
				<Collapsible.Trigger class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Example files from a track</Collapsible.Trigger>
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
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Stepwise companion (single file)</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Runs lesson code on your machine for a deployed copy of this site. Needs Bun. Run it. Copy the token it prints. Paste it into a lesson Companion section.</p>
					<h4 class="mt-4 font-medium">One-command install</h4>
					<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">This needs <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Bun</a> first.</p>
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Linux/macOS:</p>
					{@render commandBlock('Linux and macOS install', CMD_INSTALL_CURL, curlLines.current, true)}
					<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">Windows PowerShell:</p>
					{@render commandBlock('Windows PowerShell install', CMD_INSTALL_PS, installPsLines.current, true)}
					<Collapsible.Root bind:open={downloadsOpen} class="mt-4">
						<Collapsible.Trigger class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Installer notes and uninstall</Collapsible.Trigger>
						<Collapsible.Content class="mt-2">
							<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">The curl and PowerShell installers print the pairing token at install time. On Linux and macOS the installer writes the config with mode 0600; on Windows it limits the config file to your user account with a restricted ACL. If you download stepwise-companion.mjs by hand instead, it prints the token on its first run.</p>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Run it again any time. Re-running keeps your token.</p>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">If your site origin says <code class="font-mono">origin-not-allowed</code>, add your site address to <code class="font-mono">allowedOrigins</code> in the config file, save, and restart the companion. Details are in <a href="#companion" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Install details and troubleshooting</a> in the Companion tab above.</p>
					<h4 class="mt-4 font-medium">Uninstall the companion</h4>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Stop the companion first. On Linux or macOS, delete the launcher at <code class="font-mono">~/.local/bin/stepwise-companion</code>, the bundle folder at <code class="font-mono">~/.local/share/stepwise</code>, and the config at <code class="font-mono">~/.config/stepwise/companion.json</code>. On Windows, delete the install folder the installer prints (it holds the bundle and the <code class="font-mono">stepwise-companion.cmd</code> launcher) and the config at <code class="font-mono">~/.config/stepwise/companion.json</code>, and remove that install folder from your user PATH.</p>
						</Collapsible.Content>
					</Collapsible.Root>
					<p class="mt-2 text-sm"><a href="/downloads/stepwise-companion.mjs" download class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Download stepwise-companion.mjs</a></p>
					{@render commandBlock('Run the companion', CMD_COMPANION_FILE, companionFileLines.current)}
				</div>
			</div>
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Build-curriculum skill</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Teaches any coding agent to build a new Stepwise track or lessons. Give it to your agent. Or use the copyable prompt in <a href="#build-with-ai" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Build lessons with any AI</a> above.</p>
					<p class="mt-2 text-sm"><a href="/build-curriculum-skill.md" download class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Download build-curriculum-skill.md</a></p>
				</div>
			</div>
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Bun</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Runs the companion file. Install it from <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">bun.sh</a>. Verify with the command below.</p>
					{@render commandBlock('Check Bun', CMD_BUN_VERSION, bunVersionLines.current)}
				</div>
			</div>
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Dart, Go, Rust, and Python toolchains</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Install the language you want to learn from its official page: <a href="https://dart.dev/get-dart" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Dart</a>, <a href="https://go.dev/doc/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Go</a>, or <a href="https://www.rust-lang.org/tools/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Rust</a>, or <a href="https://www.python.org/downloads/" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Python</a>. Then run its verify command.</p>
					{@render commandBlock('Check toolchains', CMD_VERIFY_ALL, verifyAllLines.current)}
					<p class="mt-2 text-sm text-neutral-500 dark:text-neutral-400">A version line from the one you installed means it is ready. Full notes are in <a href="#toolchains" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Install a language toolchain</a> above.</p>
				</div>
			</div>
		</div>
	</section>

	<section id="progress" aria-labelledby="progress-heading" class="mt-12 scroll-mt-32">
		<h2 id="progress-heading" class="text-2xl font-semibold">Progress</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			There are no accounts. Finished lessons, answers, and settings save in this browser only (IndexedDB, on this
			machine, for this site). Clearing browser data for the site deletes them.
		</p>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			To back up or move browsers, use Your data at the top of your <a href="/dashboard#your-data" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard</a>: Export progress downloads one JSON file, and
			Import progress reads it back. Import replaces current progress after you confirm. Export first if unsure.
		</p>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Reset deletes finished lessons, answers, and your motion setting from this browser's IndexedDB. Theme, companion token, and port (localStorage) survive reset and import. A progress file with no motion setting resets motion to the system default.
		</p>
	</section>

	<section id="troubleshooting" aria-labelledby="troubleshooting-heading" class="mt-12 scroll-mt-32">
		<h2 id="troubleshooting-heading" class="text-2xl font-semibold">Troubleshooting</h2>

		<Accordion.Root type="multiple" bind:value={troubleOpen} class="mt-3 rounded-2xl border border-neutral-200 dark:border-pine-800">
		<Accordion.Item value="trouble-the-dev-port-is-busy" id="trouble-the-dev-port-is-busy" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">The dev port is busy</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
							Start the server on a free port and open that address:
						</p>
						{@render commandBlock('Run on a free port', CMD_RUN_DEV_FREE, runDevFreeLines.current)}
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="trouble-a-lesson-says-the-tool-is-missing" id="trouble-a-lesson-says-the-tool-is-missing" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">A lesson says the tool is missing</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
							The local app server or companion cannot find the Dart, Go, Cargo, or Python (python3) binary on its PATH. Install the toolchain above. Open a new terminal so PATH updates. Restart the dev
							server or companion. Steps that do not run code still finish.
						</p>
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="trouble-the-companion-says-origin-not-allowed" id="trouble-the-companion-says-origin-not-allowed" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">The companion says origin-not-allowed</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
							A page served from localhost usually needs no origin edit. On a loopback bind with an empty <code class="font-mono">allowedOrigins</code>, localhost, 127.0.0.1, and [::1] origins are accepted. If you see <code class="font-mono">origin-not-allowed</code>, the app is likely deployed or the companion is in LAN mode. Edit <code class="font-mono">~/.config/stepwise/companion.json</code>,
							add the exact origin of the page you opened to <code class="font-mono">allowedOrigins</code> (for example
							<code class="font-mono">"allowedOrigins": ["http://127.0.0.1:5200"]</code> with your real page address). Save. Restart the companion. The error names the refused origin.
						</p>
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="trouble-the-companion-token-does-not-work" id="trouble-the-companion-token-does-not-work" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">The companion token does not work</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
							If the Companion section says "Companion reachable, but this token was rejected," copy the token again from
							<code class="font-mono">~/.config/stepwise/companion.json</code> (also printed on the first run), paste it, save, and check again. Check the port matches that file too (default 18923).
						</p>
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="trouble-the-companion-is-not-reachable" id="trouble-the-companion-is-not-reachable" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">The companion is not reachable</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
							If the Companion section says "Companion not reachable," start it with <code class="font-mono">stepwise-companion</code> (curl install), <code class="font-mono">bun stepwise-companion.mjs</code> (downloaded file), or <code class="font-mono">bun run companion</code> (repo clone). Leave it running. Check again.
						</p>
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="trouble-the-companion-port-is-already-in-use" id="trouble-the-companion-port-is-already-in-use" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">The companion port is already in use</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
							Stop the other companion. Or set <code class="font-mono">STEPWISE_COMPANION_PORT</code> before starting (for example 18924). Or change <code class="font-mono">port</code> in the config file. Restart the companion. Set that port in Companion, save, and check.
						</p>
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="trouble-progress-cannot-be-saved-or-read-in-this-browser" id="trouble-progress-cannot-be-saved-or-read-in-this-browser" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">Progress cannot be saved or read in this browser</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
							If a banner says "Progress cannot be saved in this browser (IndexedDB unavailable)" or "Progress cannot be read in this browser," private mode or blocked storage is stopping saves. Lessons still work. Progress will not persist. Open a normal window or allow storage for this site.
						</p>
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="trouble-a-run-timed-out-or-the-runner-is-busy" id="trouble-a-run-timed-out-or-the-runner-is-busy" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">A run timed out, or the runner is busy</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
							"Timed out after ... seconds" and "Not run. Runner busy" mean the step took a while or every run slot was busy. Wait and retry. If it keeps timing out, download the manual exercise folder, run its check locally, and paste the attested result back.
						</p>
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="trouble-a-check-failed-and-the-error-is-unclear" id="trouble-a-check-failed-and-the-error-is-unclear" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">A check failed and the error is unclear</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Open the step, run Check again, and use Copy fix prompt to paste the code and error into an AI chat.</p>
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="trouble-import-rejected-a-file" id="trouble-import-rejected-a-file" class="scroll-mt-32">
			<Accordion.Trigger class="min-h-11 px-4 text-base">Import rejected a file</Accordion.Trigger>
			<Accordion.Content class="px-4">
				<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
							The dashboard marks rejected files and lists the reason under each one. The companion result lists "Rejected by the companion" per path. Fix the named file (run <code class="font-mono">bun run content:check</code> in a clone, or ask the AI to reissue that file complete). Import again.
						</p>
			</Accordion.Content>
		</Accordion.Item>
		</Accordion.Root>

	</section>

	<footer class="mt-16 border-t border-neutral-200 pt-6 dark:border-pine-800">
		<p class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-neutral-600 dark:text-neutral-400">
			<span class="font-semibold text-neutral-900 dark:text-neutral-100">Stepwise</span>
			<a href="/" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Home</a>
			<a href="https://github.com/Michael-Obele/stepwise" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">GitHub repo</a>
		</p>
		<p class="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Progress stays in your browser. No accounts.</p>
	</footer>
</main>

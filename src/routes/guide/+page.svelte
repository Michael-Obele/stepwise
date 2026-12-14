<script lang="ts">
	import { cn } from '#lib/utils.js';
	import { File, Folder, Tree } from '#lib/components/magic/file-tree/index.js';
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Single source of truth: static/prompts/build-stepwise-pack.md, served at
	// /prompts/build-stepwise-pack.md. The preview box and the copy button both
	// use this fetched text, so the guide can never drift from the file.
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

	let promptBox = $state<HTMLTextAreaElement | undefined>(undefined);
	let promptCopied = $state(false);
	let copyCopiedId = $state('');
	let copyFailedId = $state('');

	async function copyCommand(id: string, text: string): Promise<void> {
		try {
			await navigator.clipboard.writeText(text);
			copyCopiedId = id;
			copyFailedId = '';
		} catch {
			copyCopiedId = '';
			copyFailedId = id;
		}
	}

	// Guide subnav scroll-spy. The sticky SiteNav is 56px (top-14 offset
	// below) plus this subnav row (py-2 around min-h-11 links, about 61px),
	// so the 1px activation line sits at 120-121px, just under both bars.
	// Active pill pairs with aria-current="true" (never colour alone);
	// light emerald-800 on emerald-50 is 7.29:1, dark emerald-200 on
	// pine-800 #1d3a2f is 9.64:1.
	const GUIDE_SECTION_IDS = [
		'start',
		'install',
		'companion',
		'manual',
		'toolchains',
		'build-with-ai',
		'import',
		'downloads',
		'progress',
		'troubleshooting'
	];
	const GUIDE_ACTIVE_PILL =
		'rounded-full bg-emerald-50 font-medium text-emerald-800 hover:bg-emerald-50 hover:text-emerald-800 dark:bg-pine-800 dark:text-emerald-200 dark:hover:bg-pine-800 dark:hover:text-emerald-200';
	let activeGuideSection = $state<string | null>(null);

	$effect(() => {
		const initial = window.location.hash.replace(/^#/, '');
		activeGuideSection = GUIDE_SECTION_IDS.includes(initial) ? initial : null;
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
			if (winner) activeGuideSection = winner.target.id;
		};
		// CSS calc inside rootMargin is not reliably accepted, so build
		// the 1px band (120..121px) in plain pixels from the current
		// viewport height, and recreate the observer on resize.
		let observer: IntersectionObserver | undefined;
		const start = () => {
			observer?.disconnect();
			const margin = `-120px 0px ${-(window.innerHeight - 120 - 1)}px 0px`;
			observer = new IntersectionObserver(onEntries, { rootMargin: margin, threshold: 0 });
			for (const id of GUIDE_SECTION_IDS) {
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

{#snippet copyCommandButton(id: string, text: string, label: string)}
	<div class="mt-2 flex flex-wrap items-center gap-2">
		<button
			type="button"
			aria-label={label}
			onclick={() => void copyCommand(id, text)}
			class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800"
		>{copyCopiedId === id ? 'Copied' : 'Copy'}</button>
		<p class="text-sm text-neutral-600 dark:text-neutral-400">Copy, then paste into a terminal on your computer.</p>
	</div>
	{#if copyFailedId === id}<p class="mt-1 text-sm text-red-700 dark:text-red-300" role="alert">Copy did not work in this browser. Select the command above and copy it manually.</p>{/if}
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
	<nav aria-label="Guide sections" class="mx-auto flex w-full max-w-3xl min-w-0 flex-nowrap items-center gap-1 overflow-x-auto px-4 py-2 md:flex-wrap md:overflow-visible">
		<a href="#start" aria-current={activeGuideSection === 'start' ? 'true' : undefined} onclick={() => (activeGuideSection = 'start')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'start' && GUIDE_ACTIVE_PILL)}>Read a lesson</a>
		<a href="#install" aria-current={activeGuideSection === 'install' ? 'true' : undefined} onclick={() => (activeGuideSection = 'install')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'install' && GUIDE_ACTIVE_PILL)}>Install</a>
		<a href="#companion" aria-current={activeGuideSection === 'companion' ? 'true' : undefined} onclick={() => (activeGuideSection = 'companion')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'companion' && GUIDE_ACTIVE_PILL)}>Companion</a>
		<a href="#manual" aria-current={activeGuideSection === 'manual' ? 'true' : undefined} onclick={() => (activeGuideSection = 'manual')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'manual' && GUIDE_ACTIVE_PILL)}>Manual folders</a>
		<a href="#toolchains" aria-current={activeGuideSection === 'toolchains' ? 'true' : undefined} onclick={() => (activeGuideSection = 'toolchains')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'toolchains' && GUIDE_ACTIVE_PILL)}>Toolchains</a>
		<a href="#build-with-ai" aria-current={activeGuideSection === 'build-with-ai' ? 'true' : undefined} onclick={() => (activeGuideSection = 'build-with-ai')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'build-with-ai' && GUIDE_ACTIVE_PILL)}>Build with AI</a>
		<a href="#import" aria-current={activeGuideSection === 'import' ? 'true' : undefined} onclick={() => (activeGuideSection = 'import')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'import' && GUIDE_ACTIVE_PILL)}>Add a language</a>
		<a href="#downloads" aria-current={activeGuideSection === 'downloads' ? 'true' : undefined} onclick={() => (activeGuideSection = 'downloads')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'downloads' && GUIDE_ACTIVE_PILL)}>Downloads</a>
		<a href="#progress" aria-current={activeGuideSection === 'progress' ? 'true' : undefined} onclick={() => (activeGuideSection = 'progress')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'progress' && GUIDE_ACTIVE_PILL)}>Progress</a>
		<a href="#troubleshooting" aria-current={activeGuideSection === 'troubleshooting' ? 'true' : undefined} onclick={() => (activeGuideSection = 'troubleshooting')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'troubleshooting' && GUIDE_ACTIVE_PILL)}>Troubleshooting</a>
	</nav>
</div>

<main class="mx-auto w-full max-w-3xl px-4 py-10">
	<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Guide</p>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Set up Stepwise on your machine</h1>
	<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
		With the companion or a local copy, your machine runs the code and it never reaches us. A deployed copy without the companion cannot run code steps. This guide has three parts, and you only need the part you came for.
	</p>
	<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">
		You do not need every toolchain. Install the language you want to learn first. Lessons that do not run code work with no toolchain at all. <a href="#troubleshooting" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Troubleshooting</a> is at the end of this guide if something goes wrong.
	</p>
	<div class="mt-4 flex flex-wrap items-center gap-2">
		<span class="text-sm font-medium">Jump to:</span>
		<a href="#start" class="inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-3 text-sm font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500">Read a lesson</a>
		<a href="#setup-code" class="inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-3 text-sm font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500">Run code</a>
		<a href="#build-ai" class="inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-3 text-sm font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500">Build lessons</a>
	</div>

	<section id="start" aria-labelledby="read-heading" class="mt-12 scroll-mt-32">
		<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Part 1</p>
		<h2 id="read-heading" class="mt-2 text-2xl font-semibold">Read a lesson</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Start reading, no setup. Say, show code, predict, quiz, fill, parsons, order, match, spotbug, trace, recall, diagram and recap steps can be finished in the browser with nothing installed. Optional Run buttons on some of them need Part 2. Run steps need Part 2 to run code, and edit steps need Part 2 to check your code; you can still write an edit step and download its exercise folder without it.
		</p>
		<p class="mt-4">
			<a href="/#curriculum" class="inline-flex min-h-11 items-center rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900">Browse all lessons</a>
		</p>
	</section>

	<div id="setup-code" class="mt-16 scroll-mt-32 border-t border-neutral-200 pt-10 dark:border-pine-800">
		<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Part 2</p>
		<h2 id="setup-code-heading" class="mt-2 text-2xl font-semibold">Run code on your machine</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Pick one path. You only need one.</p>
		<ul class="mt-4 list-none divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-pine-800 dark:border-pine-800">
			<li>
				<a href="#companion" class="flex min-h-11 flex-wrap items-baseline gap-x-3 gap-y-1 py-3 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">
					<span class="font-medium">Companion (deployed site)</span>
					<span class="text-sm text-neutral-600 dark:text-neutral-400">One command installs it. It runs on your computer, listens on this machine only by default, and prints a pairing token. A phone on your home network can use it when Stepwise is served from your computer and the companion is set to listen beyond this machine.</span>
				</a>
			</li>
			<li>
				<a href="#clone" class="flex min-h-11 flex-wrap items-baseline gap-x-3 gap-y-1 py-3 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">
					<span class="font-medium">Run the app locally</span>
					<span class="text-sm text-neutral-600 dark:text-neutral-400"><code class="font-mono">bun install</code>, then <code class="font-mono">bun run dev</code>. Your code runs in the local app server.</span>
				</a>
			</li>
			<li>
				<a href="#manual" class="flex min-h-11 flex-wrap items-baseline gap-x-3 gap-y-1 py-3 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">
					<span class="font-medium">Manual exercise folders</span>
					<span class="text-sm text-neutral-600 dark:text-neutral-400">Copy the exercise files and run your own toolchain.</span>
				</a>
			</li>
		</ul>
	</div>

	<section id="install" aria-labelledby="start-heading" class="mt-12 scroll-mt-32">
		<h2 id="start-heading" class="text-2xl font-semibold">No clone needed</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Open this site in your browser and learn. To run lesson code, install Bun and one language toolchain from the official links below,
			download the companion file, run it on your machine, and pair it in any lesson step that runs code. That is the whole setup.
			You never need to clone a repo unless you want to serve the whole app yourself; that optional path is further down this page.
		</p>
		<div class="mt-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-pine-800 dark:bg-pine-950">
			<p class="font-medium">On a phone?</p>
			<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Reading and predict steps work in the browser now, with no setup. Code steps run on your computer through the companion below. If you open this site from a public https address, a phone browser cannot talk to a companion on your home network; serve Stepwise from your computer on your home network instead, with the LAN address from the companion section below.</p>
		</div>
		<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>Install Bun, then install Dart, Go, Rust, or Python; you only need the language you want to learn first.</li>
			<li>Download <a href="/downloads/stepwise-companion.mjs" download class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">stepwise-companion.mjs</a> and run <code class="font-mono">bun stepwise-companion.mjs</code>. It listens on this machine only and prints a pairing token.</li>
			<li>Open any Run or Check step, paste the token in its Companion section, and save.</li>
			<li>A localhost-served app works with no config edit: when the companion listens on this machine only and its <code class="font-mono">allowedOrigins</code> is empty, pages served from localhost, 127.0.0.1, or [::1] are accepted as they are. If the app is not on localhost, add your deployed site address instead: put <code class="font-mono">"allowedOrigins": ["https://your-site.example"]</code> with your real site address in the config file path the companion printed, save that file, and restart the companion.</li>
			<li>Check the connection in the Companion section. It should say the companion is reachable and list its profiles.</li>
			<li>Learn. Progress stays in this browser; no account, nothing uploaded.</li>
		</ol>
	</section>

	<section aria-labelledby="companion" class="mt-12 scroll-mt-32">
		<h2 id="companion" class="scroll-mt-32 text-2xl font-semibold">Way 1: the companion, on your machine</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			With a token saved, a small program on your machine runs the code first. By default it listens on
			127.0.0.1 only. To pair it:
		</p>
		<div class="mt-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-pine-800 dark:bg-pine-950">
			<p class="font-medium">Using your phone?</p>
			<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">You install the helper on your computer. On your phone, open the same site, open a lesson step that runs code, and when Run asks you to pair, connect there. A phone cannot reach a loopback-only companion, so for a phone on the same Wi-Fi start the companion on your computer with <code class="font-mono">STEPWISE_COMPANION_HOST=0.0.0.0</code> (LAN mode), then set the companion address on the phone to the LAN address printed at startup and paste the token.</p>
		</div>
		<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>Run the companion with <code class="font-mono">bun stepwise-companion.mjs</code> in a folder that holds your content, or in a repo clone run <code class="font-mono">bun run companion</code>. Leave it running.</li>
			<li>On the first run it creates <code class="font-mono">~/.config/stepwise/companion.json</code> and prints a pairing token, a port (default 18923), and the config path. Copy the token from that terminal output. On later runs the token stays in the config file.</li>
			<li>Open any lesson step that runs code, open its Companion section, paste the token, set the port if your config uses a different one, then choose Save token.</li>
			<li>Check the origin: a localhost-served app works with no config edit, because on a loopback bind with an empty <code class="font-mono">allowedOrigins</code> the companion accepts localhost, 127.0.0.1, and [::1] origins. If the app is not on localhost, add your deployed site address: put <code class="font-mono">"allowedOrigins": ["https://your-site.example"]</code> with your real site address in the config file path printed above (or the exact origin shown in any refusal message), save that file, and restart the companion.</li>
			<li>Choose Check connection in the Companion section. It should say the companion is reachable and list its profiles.</li>
			<li>With a token saved, Run and Check try the companion first and fall back to the app server.</li>
		</ol>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			The companion pill in the site navigation shows the live companion state, so you can tell at a glance whether it is connected. The pairing box lives on the dashboard, where it is always visible, and in the Companion section of lesson steps that run code. Every companion start also prints the config file path and whether the implicit loopback allowance is active. On a loopback bind with an empty allowedOrigins, localhost-served pages just work; deployed origins still belong in allowedOrigins in that file, followed by a restart.
		</p>
		<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
			To use another config file, set <code class="font-mono">STEPWISE_COMPANION_CONFIG</code> before starting the companion; to send imports to another content folder, set <code class="font-mono">STEPWISE_CONTENT_ROOT</code> to that folder.
		</p>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
			Keep the token on your machine. It is the only thing stopping other pages on your machine from asking the companion to run code.
		</p>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
			Pairing works on the same machine by default. A phone browser cannot reach a loopback-only companion, because 127.0.0.1 is the phone itself, unless you use the opt-in LAN mode below.
		</p>

		<h3 class="mt-6 font-medium">Learn from your phone (same Wi-Fi)</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">This needs Stepwise served from your computer on your home network, as the phone box in Install above explains.</p>
		<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>On the PC, start the companion bound to the LAN with <code class="font-mono">STEPWISE_COMPANION_HOST=0.0.0.0</code>. On Linux/macOS: <code class="font-mono">STEPWISE_COMPANION_HOST=0.0.0.0 stepwise-companion</code>. On Windows PowerShell: <code class="font-mono break-all">$env:STEPWISE_COMPANION_HOST="0.0.0.0"; stepwise-companion</code>. It prints LAN addresses like <code class="font-mono">http://192.168.1.20:18923</code>.</li>
			<li>On the phone, on the same Wi-Fi, open the site, then open a lesson and its Companion section.</li>
			<li>Set Companion address to the PC LAN address printed at startup (for example <code class="font-mono">192.168.1.20</code>, no <code class="font-mono">http://</code> and no port), paste the token, choose Save token, then Check connection.</li>
			<li>LAN mode has no implicit loopback allowance, so if the origin is refused, add the phone page origin shown to <code class="font-mono">allowedOrigins</code> in the config file, for example <code class="font-mono">"allowedOrigins": ["http://192.168.1.20:5200"]</code> with your real phone page address. If you use both the phone and the PC browser, add the PC browser origin too (for example <code class="font-mono">http://127.0.0.1:5200</code>). Save the file, restart the companion, and check again.</li>
			<li>Security warning: use this only on a trusted home network. Anyone on the LAN with the token can run code on this PC. Stop the companion with Ctrl+C when you are done. The default loopback mode needs none of this.</li>
		</ol>
	</section>

	<section id="clone" aria-labelledby="clone-heading" class="mt-12 scroll-mt-32">
		<h2 id="clone-heading" class="text-2xl font-semibold">Run the whole app yourself (optional)</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Only if you want to serve Stepwise from your own machine, develop lessons against the checker, or add a runner profile. Following No clone needed above is enough to learn. Clone path:</p>

		<h3 class="mt-6 font-medium">Install Bun</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Download the installer for your system from <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">bun.sh</a>,
			then check it works:
		</p>
		<pre class="mt-3 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>bun --version</code></pre>
			{@render copyCommandButton('verify-bun-clone', 'bun --version', 'Copy Bun verify command')}
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Any recent Bun version works. The command prints a version number such as 1.4.5.</p>

		<h3 class="mt-6 font-medium">Clone the repo and install packages</h3>
		<pre class="mt-3 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>git clone https://github.com/Michael-Obele/stepwise.git
cd stepwise
bun install</code></pre>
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
		<pre class="mt-3 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>bun run dev --port 5200 --host 127.0.0.1</code></pre>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
			Then open <a href="http://127.0.0.1:5200" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">http://127.0.0.1:5200</a>.
			Port 5200 is the port this project uses by default in its docs. If that port is busy, pick another one, for example 5201, and
			open that address instead. Keep the terminal running while you learn.
		</p>
	</section>

	<section id="run-code" aria-labelledby="run-code-heading" class="mt-12 scroll-mt-32">
		<h2 id="run-code-heading" class="scroll-mt-32 text-2xl font-semibold">Run code three ways</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			With a token saved, Run and Check steps try the companion first, then the app server. Manual exercise folders are the third path, and they apply to edit steps only; run and predict steps have no folder path. You only need one of them working.
		</p>

		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Some edit steps with starter code you cannot compile yet still have a working Run button: the lesson ships a demo main that prints the result.</p>

		<h3 class="mt-6 font-medium">Way 2: the app server, running locally</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			If no companion answers, the app server is tried next. When you serve Stepwise from your own machine with the command above, that local app server runs your code with the toolchain for that language installed. See Install a language toolchain below. No pairing step. This only works when the page you open is served by that local dev server.
		</p>
	</section>

	<section aria-labelledby="manual" class="mt-12 scroll-mt-32">
		<h2 id="manual" class="scroll-mt-32 text-2xl font-semibold">Way 3: manual exercise folders</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Edit steps can give you a downloadable exercise folder: starter code, the visible tests, and a README with the check
			command for that language (<code class="font-mono">dart test</code>, <code class="font-mono">go test ./...</code>, <code class="font-mono">cargo test</code>, or
			<code class="font-mono">python3 -m unittest discover -s . -p "test_*.py" -v</code>). Unzip it, edit the starter file, run the check in that folder, then paste the
			result back in the lesson as your own attested result. This path needs no server and no companion, just the toolchain.
		</p>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Stuck on a step? Most steps have an AI help panel. It needs your own AI key from a provider you choose; set it once on the <a href="/dashboard#ai-settings" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard</a>.</p>
	</section>

	<section id="toolchains" aria-labelledby="toolchains-heading" class="mt-12 scroll-mt-32">
		<h2 id="toolchains-heading" class="text-2xl font-semibold">Install a language toolchain</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Install at least one. Each link goes to the official install page for that language. After installing, run the verify
			command in a new terminal. A version line means the tool is on your PATH.
		</p>

		<div class="mt-6 flex flex-col gap-4">
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Dart</h3>
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://dart.dev/get-dart" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dart.dev/get-dart</a>
					</p>
					<pre class="mt-3 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>dart --version</code></pre>
					{@render copyCommandButton('verify-dart', 'dart --version', 'Copy Dart verify command')}
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">Dart SDK version:</code>, for example Dart SDK version: 3.8.0 (stable) on your platform.</p>
				</div>
			</div>

			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Go</h3>
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://go.dev/doc/install" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">go.dev/doc/install</a>
					</p>
					<pre class="mt-3 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>go version</code></pre>
					{@render copyCommandButton('verify-go', 'go version', 'Copy Go verify command')}
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: <code class="font-mono">go version go1.25.x linux/amd64</code>. The last part changes with your system.</p>
				</div>
			</div>

			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Rust (through Cargo)</h3>
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://www.rust-lang.org/tools/install" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">rust-lang.org/tools/install</a>
					</p>
					<pre class="mt-3 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>cargo --version</code></pre>
					{@render copyCommandButton('verify-cargo', 'cargo --version', 'Copy Cargo verify command')}
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">cargo</code>, for example cargo 1.89.0 (a1fdb2bdc 2025-06-15).</p>
				</div>
			</div>

			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Python</h3>
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://www.python.org/downloads/" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">www.python.org/downloads</a>
					</p>
					<pre class="mt-3 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>python3 --version</code></pre>
					{@render copyCommandButton('verify-python', 'python3 --version', 'Copy Python verify command')}
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">Python</code> followed by a version number, for example Python 3.12.3.</p>
				</div>
			</div>
		</div>
	</section>

	<div id="build-ai" class="mt-16 scroll-mt-32 border-t border-neutral-200 pt-10 dark:border-pine-800">
		<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Part 3</p>
		<h2 id="build-own-heading" class="mt-2 text-2xl font-semibold">Build your own lessons</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Ask any AI for a lesson JSON, paste it in the dashboard, and the app updates the module file for you (a new module also updates track.json); in a clone, the checker proves the code compiles.</p>
	</div>

	<section id="build-with-ai" aria-labelledby="build-with-ai-heading" class="mt-12 scroll-mt-32">
		<h2 id="build-with-ai-heading" class="text-2xl font-semibold">Build lessons with any AI</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			You can grow Stepwise yourself. Give any AI this contract, let it draft lesson files, then check them on your own machine, then import the pack on your
			<a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard</a>.
			Everything stays on your machine; the import writes only into a local content folder.
		</p>
		<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>Copy or download the prompt below (or download the skill file) and paste it into any web chat or coding agent. The prompt asks before it builds: it puts its questions in one message (mode, language, scope, level, amount, new-language setup, anything not to assume, and, for existing tracks, a request to paste the current track and module files (download links below) so replacements match), each with a recommendation, then proposes a plan for your approval. Only then does it generate files.</li>
			<li>The AI returns one pack file in a labelled block headed <code class="font-mono">FILE: stepwise-pack.json</code>. Save the pack block complete and unshortened as <code class="font-mono">stepwise-pack.json</code> anywhere (for example Downloads). Pick that single file in the <a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard import section</a>; the companion writes the expanded track, module, and lesson files. With a clone, <code class="font-mono">bun run content:import &lt;pack-file&gt;</code> writes them into <code class="font-mono">./content</code> instead. If you saved loose JSON files instead, import those files directly the same way.</li>
			<li>Check the pack (or the loose files) by one of the two paths below, then import it on the <a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard import section</a> or keep them in your local copy.</li>
			<li>On the clone path, paste any FAIL or WARN lines back to the AI; it reissues a complete corrected pack file. Run <code class="font-mono">bun run content:import &lt;pack-file&gt;</code> again in the clone to expand the corrected pack, then re-run the checks. When the full check passes, reload a locally served copy and the new lessons appear there.</li>
		</ol>

		<h3 class="mt-6 font-medium">Clone path: compile proof</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Clone the repo and run <code class="font-mono">bun install</code> there. Run <code class="font-mono">bun run content:import &lt;pack-file&gt;</code> to expand a pack file into <code class="font-mono">./content</code>, or copy loose files into <code class="font-mono">content/&lt;track&gt;/</code> yourself. Copy the whole new or changed track folder into a fresh snapshot folder that holds track folders directly, then run the scoped check and the full check. On Linux or macOS:</p>
		<pre class="mt-2 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>mkdir -p /tmp/stepwise-scoped
cp -R content/&lt;track&gt; /tmp/stepwise-scoped/</code></pre>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Then run <code class="font-mono">bun run content:check -- /tmp/stepwise-scoped</code>, then the full <code class="font-mono">bun run content:check</code>. On Windows PowerShell:</p>
		<pre class="mt-2 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>New-Item -ItemType Directory -Force "$env:TEMP\stepwise-scoped" | Out-Null
Copy-Item -Recurse content\&lt;track&gt; "$env:TEMP\stepwise-scoped\"</code></pre>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Then run <code class="font-mono">bun run content:check -- "$env:TEMP\stepwise-scoped"</code>, then the full <code class="font-mono">bun run content:check</code>. Do not trim any track.json module list in the snapshot.</p>

		<h3 class="mt-6 font-medium">No-clone path: import only</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Without a clone, dashboard import validates structure and schema only. It gives no compile proof and no sequence check, so it proves the files fit the shape, not that the code compiles or the steps run in order. Use the clone path above when you need compile proof.</p>

		<h3 class="mt-6 font-medium">Your current pack files</h3>
		<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">The chat AI may ask you to paste your current track.json and the latest module.json (existing-track modes). Download them here and paste the contents into the chat.</p>
		{#each data.packTracks as packTrack (packTrack.id)}
			<p class="mt-4 font-medium">{packTrack.title}</p>
			<ul class="mt-1 list-none space-y-1 pl-0">
				<li><a href="/content-files/{packTrack.id}/track.json" download class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">track.json</a></li>
				{#each packTrack.modules as packModule (packModule.id)}
					<li><a href="/content-files/{packTrack.id}/modules/{packModule.id}/module.json" download class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">module.json ({packModule.id} · {packModule.title})</a></li>
				{/each}
			</ul>
		{/each}
		<ul class="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>Stepwise ships complete Dart, Go, and Rust tracks today. The home page counts lessons from the content files, so the number there never goes stale.</li>
			<li>Five modes: (A) a new language track, (B) new modules in an existing track, (C) a deep-dive lesson that goes deep on one part of a language inside an existing module, (D) an exam lesson, and (E) a mini-game lesson.</li>
			<li>A deep-dive lesson imports with its updated module file, so it lands inside the module and concept chain you named.</li>
			<li>An exam lesson is timed and hides feedback until you submit; the score counts your first attempt on each graded step, and passing finishes the lesson. Mini-games are exam lessons built from trace steps (trace race), ordering steps (reorder race), or bug-spotting steps (bug hunt).</li>
			<li>A generated pack can add a track for any language today, and the import accepts it.</li>
			<li>Code steps run only once a runner profile for that toolchain is added in the app code by a maintainer; until then the track imports, reading and quiz steps work, and run steps say no runner yet.</li>
		</ul>
		<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
			With a coding agent in a repo clone, use the portable skill instead; it carries the same contract plus the exact checker workflow. Download it here:
			<a href="/build-curriculum-skill.md" download class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">build-curriculum-skill.md</a>
		</p>

		<h3 class="mt-6 font-medium">Copyable prompt for any AI</h3>
		<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Paste the prompt into any AI chat and answer its questions there. The AI ends its output with a USER CHECKLIST for you: save each labelled block, run the checks on your machine, paste any FAIL or WARN lines back. If the copy button fails, the box is selected so you can copy it by hand.</p>
		<label for="build-prompt" class="sr-only">Prompt for building a Stepwise curriculum pack</label>
		<textarea
			id="build-prompt"
			bind:this={promptBox}
			readonly
			rows={14}
			value={buildPrompt}
			placeholder={promptError ? '' : 'Loading the prompt...'}
			class="mt-3 w-full rounded-xl border border-neutral-300 bg-white p-4 font-mono text-xs leading-relaxed focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900 dark:text-neutral-100"
		></textarea>
		{#if promptError}
			<div class="mt-2 flex flex-wrap items-center gap-3">
				<p role="alert" class="text-sm text-red-700 dark:text-red-300">The prompt could not be loaded from this site.</p>
				<button type="button" onclick={() => void loadPrompt()} class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Retry</button>
			</div>
		{/if}
		<div class="mt-2 flex flex-wrap items-center gap-3">
			<button
				type="button"
				onclick={() => void copyPrompt()}
				class="inline-flex min-h-11 items-center rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900"
			>Copy prompt</button>
			<a href="/prompts/build-stepwise-pack.md" download class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Download prompt</a>
			{#if promptCopied}<p class="text-sm text-emerald-800 dark:text-emerald-300" aria-live="polite">Prompt copied. Paste it into any AI chat or coding agent.</p>{/if}
		</div>
	</section>

	<section id="import" aria-labelledby="import-heading" class="mt-12 scroll-mt-32">
		<h2 id="import-heading" class="text-2xl font-semibold">Add a language or new lessons</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">This starts here, from the onboarding page. No clone needed:</p>
		<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>Copy the prompt or download the skill from <a href="#build-with-ai" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Build lessons with any AI</a>, and give it to any AI chat or coding agent.</li>
			<li>The AI returns one pack file (<code class="font-mono">stepwise-pack.json</code>). It expands to the track, module, and lesson JSON files (and a README for a new language). You can also import those loose JSON files directly if you saved them separately.</li>
			<li>Open the <a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard import section</a>, pair the companion, and upload the single pack file (it expands to the track, module, and lesson files) or the loose JSON files. You can also paste the pack text into the dashboard paste box instead of picking a file. With a clone, <code class="font-mono">bun run content:import &lt;pack-file&gt;</code> writes the expanded files into <code class="font-mono">./content</code> instead. They are written only into a local content folder on your machine. Launch the companion from the same copy root the app reads, or set <code class="font-mono">STEPWISE_CONTENT_ROOT</code> to point at its content folder, so imports land where the app reads.</li>
			<li>Single lessons and exam lessons import the same way into existing tracks: include the updated module file (module.json) in the pack so the app registers the new lesson in its module. To update or add one lesson, paste just that lesson JSON in the dashboard paste box and pick its track or module; the app updates the module file for you. Use the Module picker in the paste box to pin a new lesson to a specific module when Auto cannot tell, or choose Add new module and paste a module JSON whose lessons are full lesson objects to add a whole module in one paste.</li>
			<li>Reload the app. Custom packs appear in a locally served copy at once; a deployed copy needs a rebuild and redeploy by whoever runs it before custom packs appear there.</li>
		</ol>
		{#if data.packTree}
			<p class="mt-4 leading-relaxed text-neutral-600 dark:text-neutral-400">Real files in this repo: content/{data.packTree.trackId} modules and lessons.</p>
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
		{/if}
		<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">Dashboard import validates structure and schema only, with no compile proof and no sequence check; run <code class="font-mono">bun run content:check</code> in a local copy for compile proof. The clone and no-clone paths are spelled out in Build lessons with any AI above.</p>
	</section>

	<section id="downloads" aria-labelledby="downloads-heading" class="mt-12 scroll-mt-32">
		<h2 id="downloads-heading" class="text-2xl font-semibold">Downloads</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Everything you need, each with what it is for. The companion and the skill are single files; the rest go to official installers.</p>
		<div class="mt-6 flex flex-col gap-4">
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Stepwise companion (single file)</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">A small program that runs lesson code on your machine for a deployed copy of this site. Needs the Bun runtime. Run it, copy the pairing token it prints, and paste that token into a lesson Companion section.</p>
					<h4 class="mt-4 font-medium">One-command install</h4>
					<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">This needs <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Bun</a> first.</p>
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Linux/macOS:</p>
					<pre class="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>curl -fsSL https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.sh | sh</code></pre>
					{@render copyCommandButton('install-curl', 'curl -fsSL https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.sh | sh', 'Copy Linux and macOS install command')}
					<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">Windows PowerShell:</p>
					<pre class="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>irm https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.ps1 | iex</code></pre>
					{@render copyCommandButton('install-powershell', 'irm https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.ps1 | iex', 'Copy Windows PowerShell install command')}
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">The curl and PowerShell installers print the pairing token at install time. On Linux and macOS the installer writes the config with mode 0600; on Windows it limits the config file to your user account with a restricted ACL. If you download stepwise-companion.mjs by hand instead, it prints the token on its first run.</p>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Run it again any time. Re-running keeps your token.</p>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">If your site origin says <code class="font-mono">origin-not-allowed</code>, the app is not being served from localhost (or the companion is in LAN mode). Add your deployed site address to <code class="font-mono">allowedOrigins</code> in the config file it prints, using a line like <code class="font-mono">"allowedOrigins": ["https://your-site.example"]</code> with your real site address, then restart the companion. A localhost-served app needs no such edit.</p>
					<h4 class="mt-4 font-medium">Uninstall the companion</h4>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Stop the companion first. On Linux or macOS, delete the launcher at <code class="font-mono">~/.local/bin/stepwise-companion</code>, the bundle folder at <code class="font-mono">~/.local/share/stepwise</code>, and the config at <code class="font-mono">~/.config/stepwise/companion.json</code>. On Windows, delete the install folder the installer prints (it holds the bundle and the <code class="font-mono">stepwise-companion.cmd</code> launcher) and the config at <code class="font-mono">~/.config/stepwise/companion.json</code>, and remove that install folder from your user PATH.</p>
					<p class="mt-2 text-sm"><a href="/downloads/stepwise-companion.mjs" download class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Download stepwise-companion.mjs</a></p>
					<pre class="mt-2 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>bun stepwise-companion.mjs</code></pre>
				</div>
			</div>
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Build-curriculum skill</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">The portable skill that teaches any coding agent how to build a new Stepwise track or lessons. Give the file to your agent, or use the copyable prompt in <a href="#build-with-ai" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Build lessons with any AI</a> above.</p>
					<p class="mt-2 text-sm"><a href="/build-curriculum-skill.md" download class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Download build-curriculum-skill.md</a></p>
				</div>
			</div>
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Bun</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">The JavaScript runtime that runs the companion file. Install it from <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">bun.sh</a>, then verify with the command below.</p>
					<pre class="mt-2 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>bun --version</code></pre>
					{@render copyCommandButton('verify-bun', 'bun --version', 'Copy Bun verify command')}
				</div>
			</div>
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Dart, Go, Rust, and Python toolchains</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Install the language you want to learn from its official page: <a href="https://dart.dev/get-dart" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Dart</a>, <a href="https://go.dev/doc/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Go</a>, or <a href="https://www.rust-lang.org/tools/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Rust</a>, or <a href="https://www.python.org/downloads/" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Python</a>. Then run its verify command.</p>
					<pre class="mt-2 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>dart --version
go version
cargo --version
python3 --version</code></pre>
					{@render copyCommandButton('verify-toolchains', 'dart --version\ngo version\ncargo --version\npython3 --version', 'Copy toolchain verify commands')}
					<p class="mt-2 text-sm text-neutral-500 dark:text-neutral-400">A version line from the one you installed means it is ready. Full notes are in <a href="#toolchains" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Install a language toolchain</a> above.</p>
				</div>
			</div>
		</div>
	</section>

	<section id="progress" aria-labelledby="progress-heading" class="mt-12 scroll-mt-32">
		<h2 id="progress-heading" class="text-2xl font-semibold">Progress</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			There are no accounts. Finished lessons, answers, and settings save in this browser only (IndexedDB storage on this
			machine, for this site). Clearing browser data for the site deletes them.
		</p>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			To keep a backup or move to another browser, use Your data at the top of your <a href="/dashboard#your-data" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard</a>: Export progress downloads one JSON file, and
			Import progress reads that file back. Import replaces current progress after you confirm, so export first if unsure.
		</p>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Reset deletes finished lessons, answers, and your motion setting from this browser's IndexedDB. Your theme choice and companion token and port (saved in localStorage) survive reset and import.
		</p>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Importing a progress file without a motion setting resets motion to the system default.
		</p>
	</section>

	<section id="troubleshooting" aria-labelledby="troubleshooting-heading" class="mt-12 scroll-mt-32">
		<h2 id="troubleshooting-heading" class="text-2xl font-semibold">Troubleshooting</h2>

		<ul class="mt-3 list-disc space-y-1 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li><a href="#trouble-the-dev-port-is-busy" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">The dev port is busy</a></li>
			<li><a href="#trouble-a-lesson-says-the-tool-is-missing" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">A lesson says the tool is missing</a></li>
			<li><a href="#trouble-the-companion-says-origin-not-allowed" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">The companion says origin-not-allowed</a></li>
			<li><a href="#trouble-the-companion-token-does-not-work" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">The companion token does not work</a></li>
			<li><a href="#trouble-the-companion-is-not-reachable" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">The companion is not reachable</a></li>
			<li><a href="#trouble-the-companion-port-is-already-in-use" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">The companion port is already in use</a></li>
			<li><a href="#trouble-progress-cannot-be-saved-or-read-in-this-browser" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Progress cannot be saved or read in this browser</a></li>
			<li><a href="#trouble-a-run-timed-out-or-the-runner-is-busy" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">A run timed out, or the runner is busy</a></li>
			<li><a href="#trouble-a-check-failed-and-the-error-is-unclear" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">A check failed and the error is unclear</a></li>
			<li><a href="#trouble-import-rejected-a-file" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Import rejected a file</a></li>
		</ul>

		<h3 id="trouble-the-dev-port-is-busy" class="mt-6 scroll-mt-32 font-medium">The dev port is busy</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Start the server on a free port and open that address:
		</p>
		<pre class="mt-3 overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-sm text-neutral-900 dark:bg-pine-950 dark:text-neutral-100"><code>bun run dev --port 5201 --host 127.0.0.1</code></pre>

		<h3 id="trouble-a-lesson-says-the-tool-is-missing" class="mt-6 scroll-mt-32 font-medium">A lesson says the tool is missing</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			That state means the program trying to run your code (the local app server or the companion) cannot find the Dart, Go, Cargo, or Python (python3) binary on its PATH. Install the toolchain above, open a new terminal so PATH updates, then restart the dev
			server or companion. Steps that do not run code still finish without the tool.
		</p>

		<h3 id="trouble-the-companion-says-origin-not-allowed" class="mt-6 scroll-mt-32 font-medium">The companion says origin-not-allowed</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			A page served from localhost normally needs no origin edit: on a loopback bind with an empty <code class="font-mono">allowedOrigins</code>, localhost, 127.0.0.1, and [::1] origins are accepted. If you see <code class="font-mono">origin-not-allowed</code>, the app is likely deployed or the companion is in LAN mode. Edit <code class="font-mono">~/.config/stepwise/companion.json</code>,
			add the exact origin of the page you opened to <code class="font-mono">allowedOrigins</code> (for example
			<code class="font-mono">"allowedOrigins": ["http://127.0.0.1:5200"]</code> with your real page address), save, then restart the companion. The error message names the origin it refused.
		</p>

		<h3 id="trouble-the-companion-token-does-not-work" class="mt-6 scroll-mt-32 font-medium">The companion token does not work</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			If the Companion section says "Companion reachable, but this token was rejected," copy the token again from
			<code class="font-mono">~/.config/stepwise/companion.json</code> (also printed on the first run), paste it, save, and check again. Check the port matches that file too (default 18923).
		</p>

		<h3 id="trouble-the-companion-is-not-reachable" class="mt-6 scroll-mt-32 font-medium">The companion is not reachable</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			If the Companion section says "Companion not reachable," start it with <code class="font-mono">stepwise-companion</code> (curl install), <code class="font-mono">bun stepwise-companion.mjs</code> (downloaded file), or <code class="font-mono">bun run companion</code> (repo clone), leave it running, then check again.
		</p>

		<h3 id="trouble-the-companion-port-is-already-in-use" class="mt-6 scroll-mt-32 font-medium">The companion port is already in use</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Stop the other companion, or set <code class="font-mono">STEPWISE_COMPANION_PORT</code> before starting (for example 18924), or change <code class="font-mono">port</code> in the config file. Restart the companion, then set that same port in the Companion section, save, and check.
		</p>

		<h3 id="trouble-progress-cannot-be-saved-or-read-in-this-browser" class="mt-6 scroll-mt-32 font-medium">Progress cannot be saved or read in this browser</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			If a banner says "Progress cannot be saved in this browser (IndexedDB unavailable)" or "Progress cannot be read in this browser," private mode or blocked storage is stopping saves. Lessons still work there, but progress will not persist; open a normal window or allow storage for this site.
		</p>

		<h3 id="trouble-a-run-timed-out-or-the-runner-is-busy" class="mt-6 scroll-mt-32 font-medium">A run timed out, or the runner is busy</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			"Timed out after ... seconds" and "Not run. Runner busy" mean the step took a while or every run slot was busy. Wait and retry; if it keeps timing out, download the manual exercise folder, run its check locally, and paste the attested result back to finish.
		</p>

		<h3 id="trouble-a-check-failed-and-the-error-is-unclear" class="mt-6 scroll-mt-32 font-medium">A check failed and the error is unclear</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Open the step, run Check again, and use Copy fix prompt to paste the code and error into an AI chat.</p>

		<h3 id="trouble-import-rejected-a-file" class="mt-6 scroll-mt-32 font-medium">Import rejected a file</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			The dashboard marks rejected files and lists the reason under each one, and the companion result lists "Rejected by the companion" per path. Fix the named file (run <code class="font-mono">bun run content:check</code> in a clone, or ask the AI to reissue that file complete), then import again.
		</p>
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

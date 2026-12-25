<script lang="ts">
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import { onMount, tick } from 'svelte';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import * as Accordion from '#lib/components/ui/accordion/index.js';
	import * as Collapsible from '#lib/components/ui/collapsible/index.js';
	import { useHighlightedCode } from '#lib/components/hooks/use-highlighted-code.svelte.js';
	import { CMD_BUN_VERSION, CMD_COMPANION_FILE, CMD_INSTALL_CURL, CMD_INSTALL_PS } from '#lib/components/setup/commands.js';
	import CommandBlock from '#lib/components/setup/CommandBlock.svelte';
	import SetupSubnav from '../SetupSubnav.svelte';
	const RUN_SECTIONS = [
		{ id: 'setup-code', label: 'Run code' },
		{ id: 'toolchains', label: 'Toolchains' }
	];

	// Commands shown on this page. The text is exact, line by line.
	const CMD_CLONE =
		'git clone https://github.com/Michael-Obele/stepwise.git\ncd stepwise\nbun install';
	const CMD_RUN_DEV = 'bun run dev --port 5200 --host 127.0.0.1';
	const CMD_DART = 'dart --version';
	const CMD_GO = 'go version';
	const CMD_CARGO = 'cargo --version';
	const CMD_PYTHON = 'python3 --version';
	const CMD_COMPANION_CMD = 'stepwise-companion';
	const CMD_TAILSCALE = 'tailscale serve --bg http://127.0.0.1:18923';
	const CMD_TAILSCALE_FUNNEL = 'tailscale funnel --bg 18923';
	const CMD_CLOUDFLARED = 'cloudflared tunnel --url http://127.0.0.1:18923';
	const bunVersionLines = useHighlightedCode(() => CMD_BUN_VERSION, () => 'bash');
	const cloneLines = useHighlightedCode(() => CMD_CLONE, () => 'bash');
	const runDevLines = useHighlightedCode(() => CMD_RUN_DEV, () => 'bash');
	const dartLines = useHighlightedCode(() => CMD_DART, () => 'bash');
	const goLines = useHighlightedCode(() => CMD_GO, () => 'bash');
	const cargoLines = useHighlightedCode(() => CMD_CARGO, () => 'bash');
	const pythonLines = useHighlightedCode(() => CMD_PYTHON, () => 'bash');
	const curlLines = useHighlightedCode(() => CMD_INSTALL_CURL, () => 'bash');
	const installPsLines = useHighlightedCode(() => CMD_INSTALL_PS, () => 'bash');
	const companionCmdLines = useHighlightedCode(() => CMD_COMPANION_CMD, () => 'bash');
	const companionFileLines = useHighlightedCode(() => CMD_COMPANION_FILE, () => 'bash');
	const tailscaleLines = useHighlightedCode(() => CMD_TAILSCALE, () => 'bash');
	const funnelLines = useHighlightedCode(() => CMD_TAILSCALE_FUNNEL, () => 'bash');
	const cloudflaredLines = useHighlightedCode(() => CMD_CLOUDFLARED, () => 'bash');

	// Three ways to run code. Tabs switch the panel; hash deep links pick
	// the panel first, then scroll to the target inside it.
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
	const TOOLCHAIN_BY_HASH: Record<string, string> = {
		'toolchain-dart': 'dart',
		'toolchain-go': 'go',
		'toolchain-rust': 'rust',
		'toolchain-python': 'python'
	};

	async function applyHashToSetup(): Promise<void> {
		const hash = window.location.hash.replace(/^#/, '');
		if (!hash) return;
		const path = PATH_BY_HASH[hash];
		if (path) activePath = path;
		const toolchain = TOOLCHAIN_BY_HASH[hash];
		if (toolchain && !toolchainOpen.includes(toolchain)) {
			toolchainOpen = [...toolchainOpen, toolchain];
		}
		await tick();
		const scroll = () =>
			document.getElementById(hash)?.scrollIntoView({ block: 'start', behavior: 'instant' });
		requestAnimationFrame(() => requestAnimationFrame(scroll));
		// Font swap can grow text above the target after the first scroll.
		// Scroll once more when fonts settle, if the hash is still this one.
		if (document.fonts) {
			void document.fonts.ready.then(() => {
				if (window.location.hash.replace(/^#/, '') === hash) scroll();
			});
		}
	}

	onMount(() => {
		void applyHashToSetup();
		const onHash = () => void applyHashToSetup();
		window.addEventListener('hashchange', onHash);
		return () => window.removeEventListener('hashchange', onHash);
	});
</script>

<svelte:head>
	<title>Run code on your machine: Stepwise</title>
	<meta
		name="description"
		content="Run lesson code with the companion, a local copy of Stepwise, or manual exercise folders, and install a language toolchain."
	/>
</svelte:head>

<SetupSubnav sections={RUN_SECTIONS} label="Run code sections" />

<main class="mx-auto w-full max-w-4xl px-4 pt-6 pb-10">
	<a href="/setup" class="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"><ArrowLeft class="size-4" aria-hidden="true" />All setup</a>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Run code on your machine</h1>
	<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
		Your machine runs the code, so a deployed copy without the companion cannot run code steps. Pick one way: companion, local app, or manual folders, plus your language toolchain.
	</p>

	<div id="setup-code" class="mt-8 scroll-mt-32">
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
		<h3 id="companion" class="mt-6 scroll-mt-32 text-lg font-semibold">Quick start</h3>
		<ol class="mt-3 list-decimal space-y-3 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>
				<strong class="font-medium text-neutral-900 dark:text-neutral-100">Install.</strong> <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Install Bun</a>, then the one language you want to learn (<a href="#toolchains" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">toolchain steps</a> below). Then install the companion. Linux/macOS:
				<CommandBlock title="Linux and macOS install" code={CMD_INSTALL_CURL} lines={curlLines.current} wrap />
				<Collapsible.Root class="mt-3">
					<Collapsible.Trigger class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Windows PowerShell install<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Collapsible.Trigger>
					<Collapsible.Content class="mt-2">
						<CommandBlock title="Windows PowerShell install" code={CMD_INSTALL_PS} lines={installPsLines.current} wrap />
					</Collapsible.Content>
				</Collapsible.Root>
				<p class="mt-2 text-sm">Or download <a href="/downloads/stepwise-companion.mjs" download class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">stepwise-companion.mjs</a> by hand.</p>
			</li>
			<li>
				<strong class="font-medium text-neutral-900 dark:text-neutral-100">Run it.</strong> After the installer, run <code class="font-mono text-sm">stepwise-companion</code> in any terminal. If you downloaded the file by hand, run the bun command instead. Leave the terminal open: it listens on this machine only (127.0.0.1) and prints a pairing token, a port (default 18923), and the config path. Copy the token.
				<CommandBlock title="Run the installed companion" code={CMD_COMPANION_CMD} lines={companionCmdLines.current} />
				<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Downloaded the file by hand?</p>
				<CommandBlock title="Run the downloaded companion" code={CMD_COMPANION_FILE} lines={companionFileLines.current} />
			</li>
			<li>
				<strong class="font-medium text-neutral-900 dark:text-neutral-100">Pair in a lesson.</strong> Open any Run or Check step and its Companion section. Paste the token (port 18923 unless your config differs), choose Save token, then Check connection. It should say reachable and list its profiles.
			</li>
		</ol>
		<p class="mt-3 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
			Keep the token on your machine. It is the only thing stopping other pages on your machine from asking the companion to run code. Progress stays in this browser. No account. Nothing uploaded.
		</p>
		<Collapsible.Root class="mt-6">
			<Collapsible.Trigger class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Use it from your phone (home network)<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Collapsible.Trigger>
			<Collapsible.Content class="mt-3">
				<p class="leading-relaxed text-neutral-600 dark:text-neutral-400">Reading works on a phone with no setup, including on the deployed site. Code steps run on your computer through the companion. On the same Wi-Fi, pair the phone with the computer LAN address below; from anywhere, use an HTTPS tunnel address in the next section. Serving Stepwise from your computer is optional and only matters if you want the app-server runner instead of the companion.</p>
				<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
					<li>On your computer, start the companion in LAN mode with <code class="font-mono">STEPWISE_COMPANION_HOST=0.0.0.0</code>. Linux/macOS: <code class="font-mono">STEPWISE_COMPANION_HOST=0.0.0.0 stepwise-companion</code>. Windows PowerShell: <code class="font-mono break-all">$env:STEPWISE_COMPANION_HOST="0.0.0.0"; stepwise-companion</code>. Startup prints LAN addresses such as <code class="font-mono">http://192.168.1.20:18923</code>.</li>
					<li>On the phone, on the same Wi-Fi, open the site and a code step. Open Companion.</li>
					<li>Set Companion address to the LAN address printed at startup (for example <code class="font-mono">192.168.1.20</code>, with no <code class="font-mono">http://</code> and no port). Paste the token. Choose Save token, then Check connection. Your browser may ask permission to reach the companion on this device; choose Allow.</li>
					<li>Pairing saves this site origin automatically when you have not set an explicit <code class="font-mono">allowedOrigins</code> list, so no config edit is needed. Only if you did set an explicit list, add the page origin there (for example <code class="font-mono">"allowedOrigins": ["https://your-deployed-site.example"]</code> with your real address), save, restart the companion, and check again. Add your computer browser origin too if you use both.</li>
					<li>Use LAN mode only on a trusted home network. Anyone on it who has the token can run code on your computer. Stop the companion with Ctrl+C when done.</li>
				</ol>
			</Collapsible.Content>
		</Collapsible.Root>
		<Collapsible.Root class="mt-3">
			<Collapsible.Trigger class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Use it from anywhere (internet)<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Collapsible.Trigger>
			<Collapsible.Content class="mt-3 space-y-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
				<p>Your computer runs the companion. The phone opens this site. Pick one option below. Run its command on the computer. Paste the https address and the token on the phone.</p>
				<h4 class="font-medium text-neutral-900 dark:text-neutral-100">Option A: Tailscale (private, recommended)</h4>
				<div class="flex flex-wrap items-center gap-2" aria-label="Steps">
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">1. Install Tailscale on the phone and computer</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">2. Sign in to the same account on both</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">3. Turn on HTTPS certificates for your tailnet</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">4. Run the command below</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">5. Copy the https address it prints</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">6. On the phone: paste address and token, choose Save token</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">7. Choose Check connection</span>
				</div>
				<CommandBlock title="Tailscale serve" code={CMD_TAILSCALE} lines={tailscaleLines.current} />
				<p class="text-sm">Only devices on your tailnet can reach it. If the phone browser cannot resolve the tailnet name (Chrome Secure DNS can bypass the Tailscale resolver), use Funnel in Option B instead. Its address resolves publicly.</p>
				<h4 class="font-medium text-neutral-900 dark:text-neutral-100">Option B: Tailscale Funnel (public internet, simplest)</h4>
				<div class="flex flex-wrap items-center gap-2" aria-label="Steps">
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">1. Sign in to Tailscale on the computer</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">2. Turn on HTTPS certificates for your tailnet</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">3. Run the command below</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">4. Copy the public https address</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">5. On the phone: paste address and token, choose Save token</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">6. Choose Check connection</span>
				</div>
				<CommandBlock title="Tailscale funnel" code={CMD_TAILSCALE_FUNNEL} lines={funnelLines.current} />
				<p class="text-sm">The address stays the same across restarts. Anyone with the address can reach the companion, but running code still needs your token. Do not share the address. Turn it off with <code class="font-mono">tailscale funnel --bg 18923 off</code>.</p>
				<h4 class="font-medium text-neutral-900 dark:text-neutral-100">Option C: Cloudflare Tunnel or any HTTPS reverse proxy (public)</h4>
				<div class="flex flex-wrap items-center gap-2" aria-label="Steps">
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">1. Install cloudflared on the computer</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">2. Run the command below</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">3. Copy the https address it prints</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">4. On the phone: paste address and token, choose Save token</span>
					<ArrowRightIcon class="size-4 shrink-0" aria-hidden="true" />
					<span class="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white">5. Choose Check connection</span>
				</div>
				<CommandBlock title="Cloudflare quick tunnel" code={CMD_CLOUDFLARED} lines={cloudflaredLines.current} />
				<p class="text-sm">A quick tunnel address changes every restart. Paste the new address on the phone each time, or use a named tunnel with your own domain. Any HTTPS reverse proxy that forwards to http://127.0.0.1:18923 works the same way. Anyone with the address and the token can run code on your computer. Do not share either one.</p>
				<p>Pairing from the deployed site saves its origin automatically when you have not set an explicit <code class="font-mono">allowedOrigins</code> list, so no restart is needed. Only with an explicit list do you add the page origin there manually, save, and restart. For example <code class="font-mono break-all">"allowedOrigins": ["https://stepws.netlify.app", "http://127.0.0.1:5200"]</code> in <code class="font-mono">companion.json</code>.</p>
				<p>Treat the address like the token: anyone who has both can run code on your computer. Never port-forward the plain http companion address directly to the internet: the token would travel in clear text and anyone could probe the companion. Always put HTTPS in front of it. Stop the tunnel and the companion with Ctrl+C when done.</p>
			</Collapsible.Content>
		</Collapsible.Root>
		<Collapsible.Root class="mt-3">
			<Collapsible.Trigger class="group gap-2 inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input">Install details and troubleshooting<ChevronDownIcon class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Collapsible.Trigger>
			<Collapsible.Content class="mt-3 space-y-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
				<p>First run creates <code class="font-mono">~/.config/stepwise/companion.json</code>. Later runs keep the token in that file. Each start prints the config path. In a repo clone, <code class="font-mono">bun run companion</code> does the same job.</p>
				<p>A page served from localhost needs no config edit. With no explicit <code class="font-mono">allowedOrigins</code> list, the companion accepts localhost, 127.0.0.1, and [::1]. If the app is not on localhost, add your site address to <code class="font-mono">allowedOrigins</code> in that file. For example <code class="font-mono">"allowedOrigins": ["https://your-site.example"]</code> with your real address. Save and restart the companion. Pairing from a deployed site saves that site origin automatically when you have not set an explicit allowedOrigins list, so any production URL works after one pairing. The pairing box can also show a QR code: choose your tunnel service there, paste its HTTPS address once, and the phone pairs by scanning. From an HTTPS page your browser may ask permission to reach the companion on this device; choose Allow, or use an HTTPS tunnel address for the companion where prompts are not supported.</p>
				<p>To use another config file, set <code class="font-mono">STEPWISE_COMPANION_CONFIG</code> before starting. To send imports to another content folder, set <code class="font-mono">STEPWISE_CONTENT_ROOT</code> to that folder. Lesson imports start on <a href="/setup/build#import" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Build your own lessons</a>.</p>
				<p>The companion pill in the top navigation shows live state. You can also pair on the <a href="/dashboard" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard</a>. Re-running keeps your token. Uninstall steps are in <a href="/setup/build#downloads" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Downloads</a>.</p>
			</Collapsible.Content>
		</Collapsible.Root>
	</section>
			</Tabs.Content>
			<Tabs.Content value="local">

	<section id="clone" aria-labelledby="clone-heading" class="mt-12 scroll-mt-32">
		<h2 id="clone-heading" class="text-2xl font-semibold">Run the whole app yourself (optional)</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Only if you want to serve Stepwise yourself, develop lessons against the checker, or add a runner profile. The Companion tab is enough to learn.</p>

		<h3 class="mt-6 text-lg font-semibold">Install Bun</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Download the installer for your system from <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">bun.sh</a>,
			then check it works:
		</p>
		<CommandBlock title="Check Bun" code={CMD_BUN_VERSION} lines={bunVersionLines.current} />
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Any recent Bun version works. The command prints a version number such as 1.4.5.</p>

		<h3 class="mt-6 text-lg font-semibold">Clone the repo and install packages</h3>
		<CommandBlock title="Clone and install" code={CMD_CLONE} lines={cloneLines.current} />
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
		<CommandBlock title="Run the app" code={CMD_RUN_DEV} lines={runDevLines.current} />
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

		<h3 class="mt-6 text-lg font-semibold">Way 2: the app server, running locally</h3>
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

		<Accordion.Root type="multiple" bind:value={toolchainOpen} class="mt-6 rounded-xl border border-neutral-200 dark:border-pine-800">
			<Accordion.Item value="dart" id="toolchain-dart" class="scroll-mt-32">
				<Accordion.Trigger class="min-h-11 px-4 text-base">Dart install</Accordion.Trigger>
				<Accordion.Content class="px-4">
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://dart.dev/get-dart" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dart.dev/get-dart</a>
					</p>
					<CommandBlock title="Dart check" code={CMD_DART} lines={dartLines.current} />
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">Dart SDK version:</code>, for example Dart SDK version: 3.8.0 (stable) on your platform.</p>
				</Accordion.Content>
			</Accordion.Item>
			<Accordion.Item value="go" id="toolchain-go" class="scroll-mt-32">
				<Accordion.Trigger class="min-h-11 px-4 text-base">Go install</Accordion.Trigger>
				<Accordion.Content class="px-4">
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://go.dev/doc/install" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">go.dev/doc/install</a>
					</p>
					<CommandBlock title="Go check" code={CMD_GO} lines={goLines.current} />
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: <code class="font-mono">go version go1.25.x linux/amd64</code>. The last part changes with your system.</p>
				</Accordion.Content>
			</Accordion.Item>
			<Accordion.Item value="rust" id="toolchain-rust" class="scroll-mt-32">
				<Accordion.Trigger class="min-h-11 px-4 text-base">Rust install</Accordion.Trigger>
				<Accordion.Content class="px-4">
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://www.rust-lang.org/tools/install" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">rust-lang.org/tools/install</a>
					</p>
					<CommandBlock title="Cargo check" code={CMD_CARGO} lines={cargoLines.current} />
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">cargo</code>, for example cargo 1.89.0 (a1fdb2bdc 2025-06-15).</p>
				</Accordion.Content>
			</Accordion.Item>
			<Accordion.Item value="python" id="toolchain-python" class="scroll-mt-32">
				<Accordion.Trigger class="min-h-11 px-4 text-base">Python install</Accordion.Trigger>
				<Accordion.Content class="px-4">
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://www.python.org/downloads/" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">www.python.org/downloads</a>
					</p>
					<CommandBlock title="Python check" code={CMD_PYTHON} lines={pythonLines.current} />
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">Python</code> followed by a version number, for example Python 3.12.3.</p>
				</Accordion.Content>
			</Accordion.Item>
		</Accordion.Root>
	</section>
</main>

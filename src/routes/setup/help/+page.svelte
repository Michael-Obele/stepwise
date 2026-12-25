<script lang="ts">
	import { onMount, tick } from 'svelte';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import * as Accordion from '#lib/components/ui/accordion/index.js';
	import { useHighlightedCode } from '#lib/components/hooks/use-highlighted-code.svelte.js';
	import CommandBlock from '#lib/components/setup/CommandBlock.svelte';
	import SetupSubnav from '../SetupSubnav.svelte';
	const HELP_SECTIONS = [
		{ id: 'progress', label: 'Progress' },
		{ id: 'troubleshooting', label: 'Troubleshooting' }
	];
	const CMD_RUN_DEV_FREE = 'bun run dev --port 5201 --host 127.0.0.1';
	const runDevFreeLines = useHighlightedCode(() => CMD_RUN_DEV_FREE, () => 'bash');

	let troubleOpen = $state<string[]>([]);

	// The reachable item id includes "the"; accept the shorter spelling too.
	const HASH_ALIASES: Record<string, string> = {
		'trouble-companion-is-not-reachable': 'trouble-the-companion-is-not-reachable'
	};

	async function applyHashToHelp(): Promise<void> {
		const rawHash = window.location.hash.replace(/^#/, '');
		const hash = HASH_ALIASES[rawHash] ?? rawHash;
		if (!hash) return;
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

	onMount(() => {
		void applyHashToHelp();
		const onHash = () => void applyHashToHelp();
		window.addEventListener('hashchange', onHash);
		return () => window.removeEventListener('hashchange', onHash);
	});
</script>

<svelte:head>
	<title>Progress and help: Stepwise</title>
	<meta
		name="description"
		content="Where Stepwise progress lives, how to export and import it, and fixes for the common setup errors."
	/>
</svelte:head>

<SetupSubnav sections={HELP_SECTIONS} label="Help sections" />

<main class="mx-auto w-full max-w-4xl px-4 pt-6 pb-10">
	<a href="/setup" class="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"><ArrowLeft class="size-4" aria-hidden="true" />All setup</a>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Progress and help</h1>
	<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
		Progress lives in this browser, so export it before you clear site data. Troubleshooting covers the errors setup usually hits.
	</p>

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

		<Accordion.Root type="multiple" bind:value={troubleOpen} class="mt-3 rounded-xl border border-neutral-200 dark:border-pine-800">
			<Accordion.Item value="trouble-the-dev-port-is-busy" id="trouble-the-dev-port-is-busy" class="scroll-mt-32">
				<Accordion.Trigger class="min-h-11 px-4 text-base">The dev port is busy</Accordion.Trigger>
				<Accordion.Content class="px-4">
					<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
						Start the server on a free port and open that address:
					</p>
					<CommandBlock title="Run on a free port" code={CMD_RUN_DEV_FREE} lines={runDevFreeLines.current} />
				</Accordion.Content>
			</Accordion.Item>
			<Accordion.Item value="trouble-a-lesson-says-the-tool-is-missing" id="trouble-a-lesson-says-the-tool-is-missing" class="scroll-mt-32">
				<Accordion.Trigger class="min-h-11 px-4 text-base">A lesson says the tool is missing</Accordion.Trigger>
				<Accordion.Content class="px-4">
					<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
						The local app server or companion cannot find the Dart, Go, Cargo, or Python (python3) binary on its PATH. Install the toolchain from <a href="/setup/run#toolchains" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Run code on your machine</a>. Open a new terminal so PATH updates. Restart the dev
						server or companion. Steps that do not run code still finish.
					</p>
				</Accordion.Content>
			</Accordion.Item>
			<Accordion.Item value="trouble-the-companion-says-origin-not-allowed" id="trouble-the-companion-says-origin-not-allowed" class="scroll-mt-32">
				<Accordion.Trigger class="min-h-11 px-4 text-base">The companion says origin-not-allowed</Accordion.Trigger>
				<Accordion.Content class="px-4">
					<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
						A page served from localhost usually needs no origin edit. With no explicit <code class="font-mono">allowedOrigins</code> list, localhost, 127.0.0.1, and [::1] origins are accepted, and pairing from a deployed or LAN page saves that page origin automatically. If you still see <code class="font-mono">origin-not-allowed</code>, you have likely set an explicit <code class="font-mono">allowedOrigins</code> list. Then edit <code class="font-mono">~/.config/stepwise/companion.json</code>,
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
						On the <a href="/setup/build#import" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Build your own lessons</a> page, rejected files are marked with the reason under each one. The companion result lists rejected files per path. Fix the named file (run <code class="font-mono">bun run content:check</code> in a clone, or ask the AI to reissue that file complete). Import again.
					</p>
				</Accordion.Content>
			</Accordion.Item>
		</Accordion.Root>

	</section>
</main>

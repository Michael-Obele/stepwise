<script lang="ts">
	import ThemeToggle from '../../lib/components/ThemeToggle.svelte';
</script>

<svelte:head>
	<title>Set up Stepwise on your machine</title>
	<meta
		name="description"
		content="Install Bun, Dart, Go, and Rust, run Stepwise locally, and choose how lesson code runs: app server, companion, or manual exercise folders."
	/>
</svelte:head>

<header class="sticky top-0 z-40 border-b border-neutral-200 bg-white/80 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/80">
	<div class="mx-auto flex w-full max-w-3xl items-center gap-2 px-4 py-2">
		<a href="/" class="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-2 text-base font-semibold focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">
			<span aria-hidden="true" class="inline-flex size-6 items-center justify-center rounded-md bg-emerald-700 text-xs font-bold text-white">S</span>
			Stepwise
		</a>
		<nav aria-label="Guide sections" class="ml-2 flex gap-1 overflow-x-auto whitespace-nowrap">
			<a href="#install" class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100">Install</a>
			<a href="#companion" class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100">Companion</a>
			<a href="#manual" class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100">Manual folders</a>
			<a href="#progress" class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100">Progress</a>
			<a href="#troubleshooting" class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100">Troubleshooting</a>
		</nav>
		<div class="ml-auto flex shrink-0 items-center">
			<ThemeToggle />
		</div>
	</div>
</header>

<main class="mx-auto w-full max-w-3xl px-4 py-10">
	<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Setup guide</p>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Set up Stepwise on your machine</h1>
	<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
		Stepwise runs no code on a lesson server. Your machine runs it. This page takes about ten minutes: install Bun, install one or
		more language toolchains, start the app, then pick how code runs.
	</p>
	<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">
		You do not need all three toolchains. Install the language you want to learn first. Lessons that do not run code work with no
		toolchain at all.
	</p>

	<section id="install" aria-labelledby="install-heading" class="mt-12 scroll-mt-24">
		<h2 id="install-heading" class="text-2xl font-semibold">1. Install Bun and get the code</h2>

		<h3 class="mt-6 font-medium">Install Bun</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Download the installer for your system from <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">bun.sh</a>,
			then check it works:
		</p>
		<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>bun --version</code></pre>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Any recent Bun version works. The command prints a version number such as 1.4.5.</p>

		<h3 class="mt-6 font-medium">Clone the repo and install packages</h3>
		<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>git clone https://github.com/Michael-Obele/stepwise.git
cd stepwise
bun install</code></pre>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
			You need Git for the clone step. If you do not have Git, download the repo as a ZIP from
			<a href="https://github.com/Michael-Obele/stepwise" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">github.com/Michael-Obele/stepwise</a>
			and unzip it.
		</p>
	</section>

	<section id="toolchains" aria-labelledby="toolchains-heading" class="mt-12 scroll-mt-24">
		<h2 id="toolchains-heading" class="text-2xl font-semibold">2. Install a language toolchain</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Install at least one. Each link goes to the official install page for that language. After installing, run the verify
			command in a new terminal. A version line means the tool is on your PATH.
		</p>

		<div class="mt-6 flex flex-col gap-4">
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-neutral-950">
					<h3 class="font-medium">Dart</h3>
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://dart.dev/get-dart" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dart.dev/get-dart</a>
					</p>
					<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>dart --version</code></pre>
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">Dart SDK version:</code>, for example Dart SDK version: 3.8.0 (stable) on your platform.</p>
				</div>
			</div>

			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-neutral-950">
					<h3 class="font-medium">Go</h3>
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://go.dev/doc/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">go.dev/doc/install</a>
					</p>
					<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>go version</code></pre>
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: <code class="font-mono">go version go1.25.x linux/amd64</code>. The last part changes with your system.</p>
				</div>
			</div>

			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-neutral-950">
					<h3 class="font-medium">Rust (through Cargo)</h3>
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://www.rust-lang.org/tools/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">rust-lang.org/tools/install</a>
					</p>
					<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>cargo --version</code></pre>
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">cargo</code>, for example cargo 1.89.0 (a1fdb2bdc 2025-06-15).</p>
				</div>
			</div>
		</div>
	</section>

	<section aria-labelledby="run-heading" class="mt-12">
		<h2 id="run-heading" class="text-2xl font-semibold">3. Run the app</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			In the repo folder, start the dev server and open the address it prints:
		</p>
		<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>bun run dev --port 5200 --host 127.0.0.1</code></pre>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
			Then open <a href="http://127.0.0.1:5200" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">http://127.0.0.1:5200</a>.
			Port 5200 is the port this project uses by default in its docs. If that port is busy, pick another one, for example 5201, and
			open that address instead. Keep the terminal running while you learn.
		</p>
	</section>

	<section aria-labelledby="run-code-heading" class="mt-12">
		<h2 id="run-code-heading" class="text-2xl font-semibold">4. Run code three ways</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Every Run or Check step tries these paths in order. You only need one of them working.
		</p>

		<h3 class="mt-6 font-medium">Way 1: the app server, running locally</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			When you serve Stepwise from your own machine with the command above, the app server on that machine runs your code with
			the toolchains from step 2. No pairing step. This only works when the page you open is served by that local dev server.
		</p>

		<h3 id="companion" class="mt-6 scroll-mt-24 font-medium">Way 2: the companion, for a deployed copy</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			If you open Stepwise from a deployed site, a small program on your machine runs the code instead. It listens on
			127.0.0.1 only. To pair it:
		</p>
		<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>In the repo folder, in a second terminal, run <code class="font-mono">bun run companion</code>. Leave it running.</li>
			<li>On the first run it creates <code class="font-mono">~/.config/stepwise/companion.json</code> and prints a pairing token, a port (default 18923), and the config path. Copy the token from that terminal output. On later runs the token stays in the config file.</li>
			<li>Open any lesson step that runs code, open its Companion section, paste the token, set the port if your config uses a different one, then choose Save token and Check connection.</li>
			<li>With a token saved, Run and Check try the companion first and fall back to the app server.</li>
		</ol>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
			Keep the token on your machine. It is the only thing stopping other pages on your machine from asking the companion to run code.
		</p>

		<h3 id="manual" class="mt-6 scroll-mt-24 font-medium">Way 3: manual exercise folders</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Edit steps can give you a downloadable exercise folder: starter code, the visible tests, and a README with the check
			command for that language (<code class="font-mono">dart test</code>, <code class="font-mono">go test ./...</code>, or
			<code class="font-mono">cargo test</code>). Unzip it, edit the starter file, run the check in that folder, then paste the
			result back in the lesson as your own attested result. This path needs no server and no companion, just the toolchain.
		</p>
	</section>

	<section id="progress" aria-labelledby="progress-heading" class="mt-12 scroll-mt-24">
		<h2 id="progress-heading" class="text-2xl font-semibold">5. Progress</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			There are no accounts. Finished lessons, answers, and settings save in this browser only (IndexedDB storage on this
			machine, for this site). Clearing browser data for the site deletes them.
		</p>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			To keep a backup or move to another browser, use Settings on the home page: Export progress downloads one JSON file, and
			Import progress reads that file back. Import replaces current progress after you confirm, so export first if unsure.
		</p>
	</section>

	<section id="troubleshooting" aria-labelledby="troubleshooting-heading" class="mt-12 scroll-mt-24">
		<h2 id="troubleshooting-heading" class="text-2xl font-semibold">6. Troubleshooting</h2>

		<h3 class="mt-6 font-medium">The dev port is busy</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Start the server on a free port and open that address:
		</p>
		<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>bun run dev --port 5201 --host 127.0.0.1</code></pre>

		<h3 class="mt-6 font-medium">A lesson says the tool is missing</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			That state means the program trying to run your code (the local app server or the companion) cannot find the Dart, Go, or
			Cargo binary on its PATH. Install the toolchain from step 2, open a new terminal so PATH updates, then restart the dev
			server or companion. Steps that do not run code still finish without the tool.
		</p>

		<h3 class="mt-6 font-medium">The companion says origin-not-allowed</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			The companion only answers browser origins listed in its config file. Edit <code class="font-mono">~/.config/stepwise/companion.json</code>,
			add the exact origin of the page you opened to <code class="font-mono">allowedOrigins</code> (for example
			<code class="font-mono">"http://127.0.0.1:5200"</code>), save, then restart the companion. The error message names the origin it refused.
		</p>

		<h3 class="mt-6 font-medium">The companion token does not work</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Copy the token again. It is printed on the first companion run and stored in
			<code class="font-mono">~/.config/stepwise/companion.json</code>. Check the port matches that file too (default 18923), then save again in the lesson.
		</p>
	</section>

	<footer class="mt-16 border-t border-neutral-200 pt-6 dark:border-neutral-800">
		<p class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-neutral-600 dark:text-neutral-400">
			<span class="font-semibold text-neutral-900 dark:text-neutral-100">Stepwise</span>
			<a href="/" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Home</a>
			<a href="https://github.com/Michael-Obele/stepwise" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">GitHub repo</a>
		</p>
		<p class="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Progress stays in your browser. No accounts.</p>
	</footer>
</main>
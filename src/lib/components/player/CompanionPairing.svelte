<script lang="ts">
	import { onMount } from 'svelte';
	import { companionBaseUrl, companionHealth, getCompanionPort, getCompanionToken, saveCompanionPort, saveCompanionToken } from '../../runner/clientRun';
	let { onTokenSaved }: { onTokenSaved?: () => void } = $props();
	let draft = $state('');
	let draftPort = $state<number>(18923);
	let status = $state('No companion token saved in this browser yet.');
	let originProblem = $state<{ origin: string; configPath: string | null } | null>(null);
	onMount(async () => {
		draftPort = Number.parseInt(getCompanionPort(), 10);
		const token = getCompanionToken();
		if (token) {
			status = 'Companion token saved in this browser.';
			await checkConnection();
		}
	});
	async function checkConnection() {
		const health = await companionHealth();
		if (health.kind === 'ok') {
			originProblem = null;
			status = 'Companion reachable. Profiles: ' + health.profiles.join(', ') + '.';
		} else if (health.kind === 'origin-not-allowed') {
			originProblem = { origin: health.origin, configPath: health.configPath };
			status = 'Companion refused this page origin.';
		} else {
			originProblem = null;
			status =
				'Companion not reachable at ' +
				companionBaseUrl() +
				'. Start it with stepwise-companion (curl install), bun stepwise-companion.mjs (downloaded file), or bun run companion (repo clone), or continue manually.';
		}
	}
	function save() {
		saveCompanionToken(draft);
		saveCompanionPort(draftPort);
		status = draft.trim().length > 0 ? 'Token saved in this browser.' : 'Token cleared from this browser.';
		onTokenSaved?.();
		void checkConnection();
	}
</script>

<details class="mt-4 rounded-lg border border-neutral-200 dark:border-pine-800 p-3">
	<summary class="cursor-pointer text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">Companion</summary>
	<p class="mt-2 text-xs text-neutral-700 dark:text-neutral-300">
		Start the companion on this machine with <span class="font-mono">stepwise-companion</span> (curl install), <span class="font-mono">bun stepwise-companion.mjs</span> (downloaded file), or <span class="font-mono">bun run companion</span> (repo clone), paste the pairing token it printed, then save.
		The port defaults to 18923; change it only if your companion config uses another port.
		With a token saved, Run and Check try the companion first and fall back to the app server.
	</p>
	<div class="mt-2 flex flex-wrap gap-2">
		<input
			type="password"
			bind:value={draft}
			aria-label="Companion token"
			placeholder="Pairing token"
			class="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
		/>
		<input
			type="number"
			min="1"
			max="65535"
			bind:value={draftPort}
			aria-label="Companion port"
			class="w-24 rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
		/>
		<button type="button" onclick={save} class="rounded-lg bg-neutral-900 px-3 py-2 text-sm font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">Save token</button>
		<button type="button" onclick={() => void checkConnection()} class="rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">Check connection</button>
	</div>
	<p class="mt-2 text-xs text-neutral-600 dark:text-neutral-400" aria-live="polite">{status}</p>
	{#if originProblem}
		<div class="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100" role="alert">
			<p>This page origin was refused: <span class="font-mono break-all">{originProblem.origin || '(unknown origin)'}</span></p>
			{#if originProblem.configPath}
				<p class="mt-1">Config file: <span class="font-mono break-all">{originProblem.configPath}</span></p>
			{/if}
			<ol class="mt-2 list-decimal space-y-1 pl-5">
				<li>Add <span class="font-mono break-all">"{originProblem.origin}"</span> to <span class="font-mono">allowedOrigins</span> in that config file.</li>
				<li>Save the config file.</li>
				<li>Restart the companion.</li>
			</ol>
			<p class="mt-2"><a href="/guide#troubleshooting" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Guide troubleshooting</a></p>
		</div>
	{/if}
</details>

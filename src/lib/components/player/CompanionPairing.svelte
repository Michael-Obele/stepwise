<script lang="ts">
	import { onMount } from 'svelte';
	import { companionBaseUrl, companionHealth, getCompanionPort, getCompanionToken, saveCompanionPort, saveCompanionToken } from '../../runner/clientRun';
	let draft = $state('');
	let draftPort = $state<number>(18923);
	let status = $state('No companion token saved in this browser yet.');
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
		status = health
			? 'Companion reachable. Profiles: ' + health.profiles.join(', ') + '.'
			: 'Companion not reachable at ' + companionBaseUrl() + '. Start it with bun run companion, or continue manually.';
	}
	function save() {
		saveCompanionToken(draft);
		saveCompanionPort(draftPort);
		status = draft.trim().length > 0 ? 'Token saved in this browser.' : 'Token cleared from this browser.';
		void checkConnection();
	}
</script>

<details class="mt-4 rounded-lg border border-neutral-200 dark:border-neutral-800 p-3">
	<summary class="cursor-pointer text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none">Companion</summary>
	<p class="mt-2 text-xs text-neutral-700 dark:text-neutral-300">
		Run <span class="font-mono">bun run companion</span> on this machine, paste the pairing token it printed, then save.
		The port defaults to 18923; change it only if your companion config uses another port.
		With a token saved, Run and Check try the companion first and fall back to the app server.
	</p>
	<div class="mt-2 flex flex-wrap gap-2">
		<input
			type="password"
			bind:value={draft}
			aria-label="Companion token"
			placeholder="Pairing token"
			class="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
		/>
		<input
			type="number"
			min="1"
			max="65535"
			bind:value={draftPort}
			aria-label="Companion port"
			class="w-24 rounded-lg border border-neutral-300 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
		/>
		<button type="button" onclick={save} class="rounded-lg bg-neutral-900 px-3 py-2 text-sm font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">Save token</button>
		<button type="button" onclick={() => void checkConnection()} class="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 dark:text-neutral-100 px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">Check connection</button>
	</div>
	<p class="mt-2 text-xs text-neutral-600 dark:text-neutral-400" aria-live="polite">{status}</p>
</details>

<script lang="ts">
	import { onMount } from 'svelte';
import { Button } from '#lib/components/ui/button/index.js';
	import { getSettingValue, putSettingValue } from '#lib/progress/store';
	import { CODE_SETUP_HINT_DISMISSED_KEY, shouldShowSetupHint } from '#lib/runner/setupHint';

	let {
		stepType = undefined,
		examMode = false,
		probe = false,
		companionToken = null,
		runnerReady = undefined
	}: {
		stepType?: string | null;
		examMode?: boolean;
		probe?: boolean;
		companionToken?: string | null;
		runnerReady?: boolean | null;
	} = $props();

	// Dismissal persists in the IDB settings store. Until the stored value
	// has been read the hint renders nothing, so a learner who dismissed it
	// on an earlier visit never sees a flash of the card.
	let dismissed = $state(false);
	let dismissalLoaded = $state(false);

	onMount(async () => {
		try {
			const saved = await getSettingValue<boolean>(CODE_SETUP_HINT_DISMISSED_KEY);
			dismissed = saved === true;
		} catch {
			// Storage unavailable: show for this visit; reading works regardless.
			dismissed = false;
		} finally {
			dismissalLoaded = true;
		}
	});

	const visible = $derived(
		dismissalLoaded &&
			shouldShowSetupHint({ stepType, examMode, probe, companionToken, runnerReady, dismissed })
	);

	function dismiss(): void {
		dismissed = true;
		void putSettingValue(CODE_SETUP_HINT_DISMISSED_KEY, true).catch(() => {
			// Storage unavailable: the card stays hidden for this visit.
		});
	}
</script>

{#if visible}
	<div
		role="status"
		class="mb-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-pine-800 dark:bg-pine-950"
	>
		<p class="text-sm"><strong>This step runs code on your machine.</strong></p>
		<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
			You can keep reading. To run code, pick one setup path; it takes a few minutes.
		</p>
		<div class="mt-3 flex flex-wrap gap-2">
			<Button
				href="/setup/run#setup-code"
				variant="default"
				class="inline-flex min-h-11 items-center rounded-md bg-neutral-900 px-5 py-2 font-medium text-white hover:bg-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-100"
			>Set up code running</Button>
			>
			<Button variant="outline"
				type="button"
				onclick={dismiss}
				class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 bg-white px-5 py-2 font-medium text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-input dark:bg-pine-800 dark:text-neutral-100"
			>Not now</Button>
			>
		</div>
	</div>
{/if}

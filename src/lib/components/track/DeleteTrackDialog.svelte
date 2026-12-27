<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { toast } from 'svelte-sonner';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { companionFetch, getCompanionToken } from '#lib/runner/clientRun';
	import { resolveCompanionRequestBaseUrl } from '#lib/runner/companionStatus.svelte';
	import { syncContentWithCompanion } from '#lib/runner/contentSync';

	let {
		trackId,
		trackTitle,
		lessonCount,
		label = 'Delete track',
		ariaLabel,
		triggerClass = '',
		refreshOnDelete = true,
		onDeleted,
	}: {
		trackId: string;
		trackTitle: string;
		lessonCount: number;
		label?: string;
		ariaLabel?: string;
		triggerClass?: string;
		refreshOnDelete?: boolean;
		onDeleted?: () => void | Promise<void>;
	} = $props();

	const accessibleName = $derived(ariaLabel ?? 'Delete ' + trackTitle);
	let open = $state(false);
	let deleting = $state(false);
	let error = $state('');
	let needsPairing = $state(false);

	function openDialog(): void {
		error = '';
		needsPairing = false;
		open = true;
	}

	async function confirmDelete(): Promise<void> {
		if (deleting) return;
		deleting = true;
		error = '';
		needsPairing = false;
		const token = getCompanionToken();
		if (!token) {
			needsPairing = true;
			error =
				'No companion token saved in this browser. Pair the companion to delete this track, or remove content/' +
				trackId +
				' by hand.';
			toast.error('Pair the companion first.');
			deleting = false;
			return;
		}
		let base = '';
		try {
			base = await resolveCompanionRequestBaseUrl();
			const response = await companionFetch(base + '/delete-track', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					'x-stepwise-token': token,
				},
				body: JSON.stringify({ track: trackId }),
				signal: AbortSignal.timeout(30_000),
			});
			if (response.status === 404) {
				open = false;
				toast.success(trackTitle + ' was already removed.');
			} else if (!response.ok) {
				let message = 'Companion answered status ' + response.status + '.';
				try {
					const body = (await response.json()) as { message?: string; error?: string };
					if (body.message) message = body.message;
					if (body.error === 'origin-not-allowed' || message.includes('not in allowedOrigins')) {
						message += ' Add this page origin to allowedOrigins in the companion config, save, and restart it.';
					}
				} catch {
					// Keep the status message when the body is not JSON.
				}
				if (response.status === 401) {
					message = 'Companion rejected the saved token. Paste the token from its terminal again.';
					needsPairing = true;
				}
				error = message;
				toast.error('Could not delete ' + trackTitle + '.');
				return;
			} else {
				open = false;
				toast.success('Deleted ' + trackTitle + ' from content.');
			}
		} catch {
			error =
				'The companion did not answer at ' +
				(base || 'its address') +
				'. Start it and try again, or remove content/' +
				trackId +
				' by hand.';
			toast.error('Could not reach the companion.');
			return;
		} finally {
			deleting = false;
		}
		if (refreshOnDelete) await invalidateAll().catch(() => {});
		void syncContentWithCompanion().catch(() => {});
		await onDeleted?.();
	}
</script>

<Button
	type="button"
	variant="outline"
	aria-label={accessibleName}
	onclick={openDialog}
	class="min-h-11 rounded-md border-red-300 px-4 py-2 font-medium text-red-800 hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950 {triggerClass}"
>
	{label}
</Button>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Delete {trackTitle}?</Dialog.Title>
			<Dialog.Description>
				This permanently removes its {lessonCount}
				{lessonCount === 1 ? 'lesson' : 'lessons'} and track files from content/{trackId} on this
				computer. Re-import an added track by pasting its reply again; built-in tracks can be
				restored from the repo.
			</Dialog.Description>
		</Dialog.Header>
		{#if error}
			<div
				role="alert"
				class="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
			>
				<p>{error}</p>
				{#if needsPairing}
					<a
						href="/dashboard#companion-settings"
						class="mt-1 inline-flex min-h-11 items-center font-medium text-red-900 underline focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:text-red-100"
					>
						Pair the companion
					</a>
				{/if}
			</div>
		{/if}
		<Dialog.Footer class="flex flex-wrap justify-end gap-2">
			<Button
				type="button"
				variant="outline"
				disabled={deleting}
				onclick={() => (open = false)}
				class="min-h-11 rounded-md border-neutral-300 px-4 py-2 font-medium hover-quiet hover:text-inherit focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-input"
			>
				Cancel
			</Button>
			<Button
				type="button"
				variant="destructive"
				disabled={deleting}
				onclick={() => void confirmDelete()}
				class="min-h-11 rounded-md bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800 focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:outline-none dark:bg-red-700 dark:text-white dark:hover:bg-red-800"
			>
				{deleting ? 'Deleting...' : 'Delete track'}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

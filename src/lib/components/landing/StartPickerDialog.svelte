<script lang="ts">
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import { closeStartPicker, startPicker } from './startPicker.svelte.js';

	interface PickerTrack {
		id: string;
		title: string;
		lessonCount?: number;
		firstLessonId?: string;
		firstLessonTitle?: string;
	}

	let { tracks = [] }: { tracks?: PickerTrack[] } = $props();

	// Callers may supply the first lesson and lesson count from the content
	// index. Without them, a track opens on its track page so a new or renamed
	// pack never points at a guessed lesson id.
	const pickerTracks = $derived(tracks);

	function firstLessonHref(track: PickerTrack): string {
		return track.firstLessonId
			? '/learn/' + track.id + '/' + track.firstLessonId
			: '/' + track.id;
	}

	function statusLabel(track: PickerTrack): string {
		if (track.lessonCount === undefined) return '';
		return track.lessonCount >= 40 ? 'Complete' : 'Sample pack';
	}

	function rowDetail(track: PickerTrack): string {
		const parts: string[] = [];
		const status = statusLabel(track);
		if (status) parts.push(status);
		if (track.firstLessonTitle) parts.push(track.firstLessonTitle);
		return parts.join(' · ');
	}
</script>

<Dialog.Root bind:open={startPicker.open}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Pick a language to start</Dialog.Title>
			<Dialog.Description>
				You can read every lesson now. Nothing to install to start reading.
			</Dialog.Description>
		</Dialog.Header>
		<ul class="border-b border-neutral-200 dark:border-pine-800">
			{#if pickerTracks.length === 0}
				<li class="border-t border-neutral-200 px-1 py-3 text-sm text-neutral-600 dark:border-pine-800 dark:text-neutral-400">
					No tracks installed yet. Add one on the build page.
				</li>
			{/if}
			{#each pickerTracks as track (track.id)}
				{@const detail = rowDetail(track)}
				<li>
					<a
						href={firstLessonHref(track)}
						onclick={() => closeStartPicker()}
						class="flex min-h-11 items-center justify-between gap-3 border-t border-neutral-200 px-1 py-3 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800"
					>
						<span>
							<span class="flex flex-wrap items-center gap-2">
								<span class="font-medium">{track.title}</span>
							</span>
							{#if detail}
								<span class="mt-0.5 block text-sm text-neutral-600 dark:text-neutral-400">
									{detail}
								</span>
							{/if}
						</span>
						<ChevronRightIcon
							class="size-4 shrink-0 text-neutral-500 dark:text-neutral-400"
							aria-hidden="true"
						/>
					</a>
				</li>
			{/each}
		</ul>
	</Dialog.Content>
</Dialog.Root>

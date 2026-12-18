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

	// Verified first lessons (content/<track>/modules/01-basics/lessons):
	// dart, go, rust, and python all start at 01-hello. Tracks outside
	// this map fall back to their track page unless a caller supplies
	// firstLessonId, so a new pack never points at a guessed lesson.
	const FIRST_LESSON_IDS: Record<string, string> = {
		dart: '01-hello',
		go: '01-hello',
		rust: '01-hello',
		python: '01-hello'
	};
	// Status for the shipped tracks, matching the landing page rule
	// (40 or more lessons is a complete track, fewer is a sample pack).
	// A caller-supplied lessonCount always wins over this map.
	const KNOWN_STATUS: Record<string, string> = {
		dart: 'Complete',
		go: 'Complete',
		rust: 'Complete',
		python: 'Sample pack'
	};
	const FALLBACK_TRACKS: PickerTrack[] = [
		{ id: 'dart', title: 'Dart' },
		{ id: 'go', title: 'Go' },
		{ id: 'rust', title: 'Rust' },
		{ id: 'python', title: 'Python' }
	];

	const pickerTracks = $derived(tracks.length > 0 ? tracks : FALLBACK_TRACKS);

	function firstLessonHref(track: PickerTrack): string {
		const lessonId = track.firstLessonId ?? FIRST_LESSON_IDS[track.id];
		return lessonId ? '/learn/' + track.id + '/' + lessonId : '/' + track.id;
	}

	function statusLabel(track: PickerTrack): string {
		if (track.lessonCount !== undefined) {
			return track.lessonCount >= 40 ? 'Complete' : 'Sample pack';
		}
		return KNOWN_STATUS[track.id] ?? '';
	}

	function rowDetail(track: PickerTrack): string {
		const parts: string[] = [];
		const status = statusLabel(track);
		if (status) parts.push(status);
		if (track.id === 'go') parts.push('Hello program, about 9 minutes');
		else if (track.firstLessonTitle) parts.push(track.firstLessonTitle);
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
								{#if track.id === 'go'}
									<span
										class="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-pine-800 dark:text-emerald-200"
									>
										Start here
									</span>
								{/if}
							</span>
							{#if detail}
								<span class="mt-0.5 block text-sm text-neutral-600 dark:text-neutral-400">
									{detail}
								</span>
							{/if}
						</span>
						<ChevronRightIcon class="size-4 shrink-0 text-neutral-500 dark:text-neutral-400" aria-hidden="true" />
					</a>
				</li>
			{/each}
		</ul>
	</Dialog.Content>
</Dialog.Root>

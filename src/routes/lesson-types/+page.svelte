<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Player from '../../lib/components/player/Player.svelte';
	import { Button } from '../../lib/components/ui/button/index.js';
	import * as Accordion from '../../lib/components/ui/accordion/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const entries = $derived(data.entries);
	let selectedId = $state<string>('say');
	const selected = $derived(entries.find((e) => e.id === selectedId) ?? entries[0]);

	const groups = $derived.by(() => {
		const out: Array<{ name: string; id: string; entries: typeof entries }> = [];
		for (const entry of entries) {
			let group = out.find((g) => g.name === entry.group);
			if (!group) {
				group = { name: entry.group, id: entry.group.toLowerCase().replace(/[^a-z0-9]+/g, '-'), entries: [] };
				out.push(group);
			}
			group.entries.push(entry);
		}
		return out;
	});

	let panelEl = $state<HTMLElement | null>(null);
	let headingEl = $state<HTMLHeadingElement | null>(null);
	let copied = $state(false);
	let copyFailed = $state(false);

	function validId(raw: string | null | undefined): string | null {
		if (!raw) return null;
		const id = raw.replace(/^#/, '');
		return entries.some((e) => e.id === id) ? id : null;
	}

	function idFromLocation(): string | null {
		return validId(window.location.hash) ?? validId(new URLSearchParams(window.location.search).get('type'));
	}

	async function revealPanel(focus: boolean): Promise<void> {
		await tick();
		if (focus) headingEl?.focus({ preventScroll: true });
		panelEl?.scrollIntoView({ block: 'start', behavior: 'auto' });
	}

	function selectType(id: string, opts: { scroll?: boolean; updateUrl?: boolean; focus?: boolean } = {}): void {
		if (!entries.some((e) => e.id === id)) return;
		selectedId = id;
		copied = false;
		copyFailed = false;
		if (opts.updateUrl !== false) {
			history.replaceState(null, '', '#' + id);
		}
		if (opts.scroll || opts.focus) void revealPanel(opts.focus ?? false);
	}

	onMount(() => {
		const initial = idFromLocation();
		if (initial) {
			selectedId = initial;
			void revealPanel(false);
		}
		const applyFromLocation = () => {
			const id = idFromLocation();
			if (id) {
				selectedId = id;
				copied = false;
				copyFailed = false;
				void revealPanel(true);
			}
		};
		window.addEventListener('hashchange', applyFromLocation);
		window.addEventListener('popstate', applyFromLocation);
		return () => {
			window.removeEventListener('hashchange', applyFromLocation);
			window.removeEventListener('popstate', applyFromLocation);
		};
	});

	async function copyAskHint(): Promise<void> {
		if (!selected) return;
		const hint = selected.askHint;
		const lowered = hint.charAt(0).toLowerCase() + hint.slice(1);
		const text = 'In my next lesson, ' + lowered;
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			copyFailed = false;
		} catch {
			copied = false;
			copyFailed = true;
		}
	}
</script>

<svelte:head>
	<title>Lesson types: every step in Stepwise</title>
	<meta
		name="description"
		content="Every Stepwise lesson step type with a live example: say, showCode, predict, quiz, fill, edit, run, diagram, parsons, order, match, trace, spotbug, recall, and recap. Use these names when you brief an AI."
	/>
</svelte:head>

<main class="mx-auto w-full max-w-6xl min-w-0 px-4 py-10 sm:py-12">
	<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Reference</p>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Lesson types</h1>
	<p class="mt-3 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400">
		Every lesson is built from these 15 step types. Each example below is live, so you can try the real step. Use these names when you brief an AI: say, showCode, diagram, predict, quiz, fill, edit, run, parsons, order, match, trace, spotbug, recall, and recap.
	</p>
	<p class="mt-3 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
		Trying a demo does not record answers or change your lesson progress. Run and edit demos execute or check code only when your companion or local app server is set up; they still render without it. Other steps work in the browser. For building lessons with an AI, see <a href="/setup/build#build-with-ai" class="inline-flex min-h-11 items-center align-middle rounded-md px-1 text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Build lessons with any AI</a>.
	</p>

	<div class="mt-8 grid min-w-0 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
		<nav aria-label="Lesson types" class="min-w-0 lg:sticky lg:top-20 lg:self-start">
			{#each groups as group (group.name)}
				<div role="group" aria-labelledby={group.id} class={group.name === groups[0]?.name ? '' : 'mt-5'}>
					<h2 id={group.id} class="text-xs font-bold tracking-wide text-neutral-600 uppercase dark:text-neutral-400">{group.name}</h2>
					<ul class="mt-2 flex flex-wrap gap-1 lg:flex-col lg:flex-nowrap">
						{#each group.entries as entry (entry.id)}
							<li class="min-w-0">
								<button
									type="button"
									aria-current={selectedId === entry.id ? 'true' : undefined}
									onclick={() => selectType(entry.id, { scroll: true, focus: true })}
									class="inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none {selectedId === entry.id
										? 'border-emerald-700 bg-emerald-50 font-medium text-emerald-800 dark:border-emerald-500 dark:bg-pine-800 dark:text-emerald-200'
										: 'border-neutral-300 bg-white text-neutral-700 hover:border-emerald-600 hover:text-emerald-800 dark:border-pine-800 dark:bg-pine-900 dark:text-neutral-300 dark:hover:border-emerald-500 dark:hover:text-emerald-200'}"
								>
									<span>{entry.label}</span>
									<span class="font-mono text-xs">{entry.id}</span>
								</button>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
		</nav>

		{#if selected}
			<section id={selected.id} bind:this={panelEl} aria-labelledby="type-heading" class="min-w-0 scroll-mt-20">
				<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">{selected.group}</p>
				<h2 id="type-heading" bind:this={headingEl} tabindex="-1" class="mt-1 flex flex-wrap items-baseline gap-x-3 text-2xl font-semibold outline-none focus:outline-none focus-visible:outline-none">
					<span>{selected.label}</span>
					<span class="font-mono text-base font-normal text-neutral-600 dark:text-neutral-400">{selected.id}</span>
				</h2>
				<p class="sr-only" aria-live="polite" aria-atomic="true">Selected type: {selected.label} ({selected.id}).</p>
				<p class="mt-2 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400">{selected.blurb}</p>

				<div class="mt-4 flex max-w-3xl flex-wrap items-center gap-3 rounded-md border border-neutral-200 bg-white p-3 dark:border-pine-800 dark:bg-pine-900">
					<p class="min-w-0 flex-1 text-sm leading-relaxed">
						<span class="font-medium">Ask the AI:</span>
						<span>&ldquo;{selected.askHint}&rdquo;</span>
					</p>
					<Button
						type="button"
						variant="outline"
						onclick={() => void copyAskHint()}
						class="min-h-11 rounded-md border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100 dark:hover:bg-pine-800"
					>
						{copied ? 'Copied' : 'Copy prompt line'}
					</Button>
					<span class="sr-only" aria-live="polite">{copied ? 'Prompt line copied.' : ''}</span>
					{#if copyFailed}
						<p role="alert" class="w-full text-sm text-red-700 dark:text-red-300">Copy did not work here. Copy the sentence above by hand.</p>
					{/if}
				</div>

				<div class="mt-4 min-w-0 max-w-3xl overflow-hidden rounded-md border border-neutral-200 dark:border-pine-800">
					{#key selected.id}
						<Player lesson={selected.lesson} trackId={selected.trackId} trackTitle="Lesson types" recordProgress={false} embedded />
					{/key}
				</div>
			</section>
		{/if}
	</div>

	<section aria-labelledby="glance-heading" class="mt-12 min-w-0">
		<h2 id="glance-heading" class="text-2xl font-semibold">All step types at a glance</h2>
		<p class="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
			The full list in one place, for reading and for copying into a prompt. Choose a name to read it, or Try it to open its live example above.
		</p>
		<div class="mt-4 hidden min-w-0 overflow-x-auto rounded-md border border-neutral-200 lg:block dark:border-pine-800">
			<table class="w-full text-left text-sm">
				<thead class="bg-neutral-50 dark:bg-pine-900">
					<tr>
						<th scope="col" class="px-3 py-2 font-medium">Name</th>
						<th scope="col" class="px-3 py-2 font-medium">Group</th>
						<th scope="col" class="px-3 py-2 font-medium">What it does</th>
						<th scope="col" class="px-3 py-2 font-medium">Say to the AI</th>
					</tr>
				</thead>
				<tbody>
					{#each entries as entry (entry.id)}
						<tr class="border-t border-neutral-200 align-top dark:border-pine-800">
							<td class="px-3 py-1">
								<button
									type="button"
									onclick={() => selectType(entry.id, { scroll: true, focus: true })}
									class="inline-flex min-h-11 items-center gap-2 rounded-md px-2 text-left font-medium text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
								>
									<span>{entry.label}</span>
									<span class="font-mono text-xs font-normal">{entry.id}</span>
								</button>
							</td>
							<td class="px-3 py-3 text-neutral-600 dark:text-neutral-400">{entry.group}</td>
							<td class="px-3 py-3 text-neutral-600 dark:text-neutral-400">{entry.blurb}</td>
							<td class="px-3 py-3 text-neutral-600 dark:text-neutral-400">&ldquo;{entry.askHint}&rdquo;</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<div class="mt-4 rounded-md border border-neutral-200 lg:hidden dark:border-pine-800">
			<Accordion.Root type="multiple">
				{#each entries as entry (entry.id)}
					<Accordion.Item value={entry.id}>
						<Accordion.Trigger
							class="min-h-11 items-center gap-3 px-3 py-2 hover:no-underline focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-emerald-700"
						>
							<span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
								<span class="font-medium">{entry.label}</span>
								<span class="font-mono text-xs font-normal text-neutral-600 dark:text-neutral-400">{entry.id}</span>
								<span class="text-xs font-normal text-neutral-600 dark:text-neutral-400">{entry.group}</span>
							</span>
						</Accordion.Trigger>
						<Accordion.Content class="px-3">
							<p class="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
								<span class="font-medium text-neutral-900 dark:text-neutral-100">What it does:</span>
								{entry.blurb}
							</p>
							<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
								<span class="font-medium text-neutral-900 dark:text-neutral-100">Say to the AI:</span>
								&ldquo;{entry.askHint}&rdquo;
							</p>
							<Button
								type="button"
								variant="outline"
								size="sm"
								aria-label={`Try it: ${entry.label} (${entry.id})`}
								onclick={() => selectType(entry.id, { scroll: true, focus: true })}
								class="mt-3 min-h-11 rounded-md border-neutral-300 bg-white px-3 shadow-none hover:bg-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900 dark:text-neutral-100 dark:hover:bg-pine-900"
							>
								Try it
							</Button>
						</Accordion.Content>
					</Accordion.Item>
				{/each}
			</Accordion.Root>
		</div>
	</section>
</main>
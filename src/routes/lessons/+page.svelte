<script lang="ts">
	import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
	import BookOpenIcon from "@lucide/svelte/icons/book-open";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import LayersIcon from "@lucide/svelte/icons/layers";
	import LibraryIcon from "@lucide/svelte/icons/library";
	import SearchIcon from "@lucide/svelte/icons/search";
	import XIcon from "@lucide/svelte/icons/x";
	import * as Accordion from "#lib/components/ui/accordion/index.js";
	import { Badge } from "#lib/components/ui/badge/index.js";
	import { Button } from "#lib/components/ui/button/index.js";
	import * as Card from "#lib/components/ui/card/index.js";
	import { Input } from "#lib/components/ui/input/index.js";
	import { Label } from "#lib/components/ui/label/index.js";
	import * as Tabs from "#lib/components/ui/tabs/index.js";
	import DeleteTrackDialog from "#lib/components/track/DeleteTrackDialog.svelte";
	import { searchLessons } from "./lessonSearch";
	import { tick } from "svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	let tabsListEl = $state<HTMLElement | null>(null);
	let tabsBarEl = $state<HTMLDivElement | null>(null);

	const totalLessons = $derived(
		data.tracks.reduce((sum, item) => sum + item.lessons.length, 0),
	);
	const totalModules = $derived(
		data.tracks.reduce((sum, item) => sum + item.modules.length, 0),
	);

	const conceptTitles = $derived(
		new Map(
			data.tracks.flatMap((item) =>
				item.concepts.map(
					(concept) =>
						[
							item.track.id + "/" + concept.conceptId,
							concept.title,
						] as const,
				),
			),
		),
	);
	function conceptTitle(trackId: string, conceptId: string): string {
		return conceptTitles.get(trackId + "/" + conceptId) ?? conceptId;
	}

	let query = $state("");
	let activeTrack = $state("all");
	// Undefined means "all modules open", so the default needs no copy of the
	// loaded data and stays right if the content is reloaded.
	let openModules = $state<Record<string, string[] | undefined>>({});
	const trimmedQuery = $derived(query.trim());
	const searching = $derived(trimmedQuery.length > 0);
	const searchResults = $derived(searchLessons(data.tracks, query));
	const matchCount = $derived(
		searchResults.reduce((sum, result) => sum + result.count, 0),
	);

	function allModuleIds(trackId: string): string[] {
		return (
			data.tracks
				.find((item) => item.track.id === trackId)
				?.modules.map((mod) => mod.id) ?? []
		);
	}
	function openModuleIds(trackId: string): string[] {
		return openModules[trackId] ?? allModuleIds(trackId);
	}
	function setAllModules(trackId: string, open: boolean): void {
		openModules[trackId] = open ? allModuleIds(trackId) : [];
	}
	async function selectTrack(trackId: string): Promise<void> {
		activeTrack = trackId;
		await tick();
		const active = tabsListEl?.querySelector(
			'[role="tab"][aria-selected="true"]',
		) as HTMLElement | null;
		if (active && tabsListEl) {
			const listRect = tabsListEl.getBoundingClientRect();
			const activeRect = active.getBoundingClientRect();
			const activeCenter =
				activeRect.left -
				listRect.left +
				tabsListEl.scrollLeft +
				activeRect.width / 2;
			tabsListEl.scrollTo({
				left: Math.max(0, activeCenter - tabsListEl.clientWidth / 2),
				behavior: "smooth",
			});
			active.focus({ preventScroll: true });
		}
		tabsBarEl?.scrollIntoView({ behavior: "smooth", block: "start" });
	}
	function lessonCount(count: number): string {
		return count === 1 ? "1 lesson" : count + " lessons";
	}
	function moduleCount(count: number): string {
		return count === 1 ? "1 module" : count + " modules";
	}
</script>

<svelte:head>
	<title>Lessons: Stepwise</title>
	<meta
		name="description"
		content="Every lesson installed in this copy of Stepwise, searchable by track, module, concept, and lesson, including tracks you add with AI."
	/>
</svelte:head>

<main class="mx-auto w-full max-w-5xl min-w-0 px-4 py-10">
	<p
		class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300"
	>
		Installed lessons
	</p>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
		Lessons
	</h1>
	<p
		class="mt-3 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400"
	>
		Every track and lesson in this copy of Stepwise, including ones you add
		with AI. Search them, or browse one track at a time.
	</p>

	<div class="mt-4 flex flex-wrap items-center gap-2">
		<Badge variant="secondary">
			<LibraryIcon aria-hidden="true" />
			{data.tracks.length}
			{data.tracks.length === 1 ? "track" : "tracks"}
		</Badge>
		<Badge variant="secondary">
			<LayersIcon aria-hidden="true" />
			{totalModules}
			{totalModules === 1 ? "module" : "modules"}
		</Badge>
		<Badge variant="secondary">
			<BookOpenIcon aria-hidden="true" />
			{totalLessons}
			{totalLessons === 1 ? "lesson" : "lessons"}
		</Badge>
		<div class="flex flex-wrap gap-2 sm:ml-auto">
			<Button href="/setup/build#import" class="min-h-11">
				Add with AI
				<ArrowRightIcon aria-hidden="true" />
			</Button>
			<Button href="/setup" variant="outline" class="min-h-11">
				Setup
			</Button>
		</div>
	</div>

	{#if data.tracks.length === 0}
		<Card.Root class="mt-8">
			<Card.Content class="items-start gap-3">
				<p class="font-medium">No tracks installed yet.</p>
				<p class="text-muted-foreground">
					Add a track with any AI, then it shows up here.
				</p>
				<Button href="/setup/build#import" class="min-h-11">
					Add with AI
					<ArrowRightIcon aria-hidden="true" />
				</Button>
			</Card.Content>
		</Card.Root>
	{:else}
		<div class="mt-8" role="search">
			<Label for="lesson-search" class="sr-only">Search lessons</Label>
			<div class="relative">
				<SearchIcon
					class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
					aria-hidden="true"
				/>
				<Input
					id="lesson-search"
					bind:value={query}
					type="text"
					placeholder="Search lessons, modules, concepts, or tracks"
					autocomplete="off"
					class="h-11 pr-11 pl-9"
					onkeydown={(event) => {
						if (event.key === "Escape") query = "";
					}}
				/>
				{#if query.length > 0}
					<Button
						variant="ghost"
						size="icon"
						class="absolute top-0 right-0 size-11"
						onclick={() => (query = "")}
						aria-label="Clear search"
					>
						<XIcon aria-hidden="true" />
					</Button>
				{/if}
			</div>
			<p
				class="mt-2 min-h-5 text-sm text-neutral-600 dark:text-neutral-400"
				aria-live="polite"
			>
				{#if searching}
					{matchCount}
					{matchCount === 1 ? "lesson matches" : "lessons match"}
					“{trimmedQuery}” in {searchResults.length}
					{searchResults.length === 1 ? "track" : "tracks"}.
				{/if}
			</p>
		</div>

		{#if searching}
			{#if searchResults.length === 0}
				<Card.Root class="mt-6">
					<Card.Content class="items-start gap-3">
						<p class="font-medium">
							No lessons match “{trimmedQuery}”.
						</p>
						<p class="text-muted-foreground">
							Try a shorter word, a track name, or part of a
							lesson title.
						</p>
						<Button
							variant="outline"
							class="min-h-11"
							onclick={() => (query = "")}
						>
							Clear search
						</Button>
					</Card.Content>
				</Card.Root>
			{:else}
				<div class="mt-6 flex flex-col gap-4">
					{#each searchResults as result (result.track.track.id)}
						<Card.Root class="min-w-0">
							<Card.Header>
								<Card.Title role="heading" aria-level={2}>
									<a
										href={"/" + result.track.track.id}
										class="rounded-md underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
									>
										{result.track.track.title}
									</a>
								</Card.Title>
								<Card.Description>
									{result.track.track.languageVersion} · {result.count ===
									1
										? "1 matching lesson"
										: result.count + " matching lessons"}
								</Card.Description>
							</Card.Header>
							<Card.Content>
								{#each result.modules as group (group.module.id)}
									<div class="min-w-0">
										<p
											class="flex flex-wrap items-baseline gap-x-2 text-sm font-medium"
										>
											<span class="break-words">
												{group.module.title}
											</span>
											<span
												class="text-xs font-normal text-muted-foreground"
											>
												{group.matches.length}
												{group.matches.length === 1
													? "match"
													: "matches"}
											</span>
										</p>
										<div class="mt-1 flex flex-col gap-1">
											{#each group.matches as match (match.lesson.lessonId)}
												<Button
													href={"/learn/" +
														result.track.track.id +
														"/" +
														match.lesson.lessonId}
													variant="ghost"
													class="h-auto min-h-11 w-full justify-between gap-3 whitespace-normal px-3 py-2 text-left"
												>
													<span class="min-w-0">
														<span
															class="block text-sm font-medium break-words"
														>
															{match.lesson.title}
														</span>
														<span
															class="block text-xs font-normal text-muted-foreground"
														>
															{match.concept
																?.title ??
																match.lesson
																	.conceptId} ·
															{match.lesson
																.minutes} min
														</span>
													</span>
													<ArrowRightIcon
														class="shrink-0"
														aria-hidden="true"
													/>
												</Button>
											{/each}
										</div>
									</div>
								{/each}
							</Card.Content>
						</Card.Root>
					{/each}
				</div>
			{/if}
		{:else}
			<Tabs.Root bind:value={activeTrack} class="mt-6">
				<div
					bind:this={tabsBarEl}
					class="sticky top-14 z-20 scroll-mt-20 rounded-xl border border-neutral-200 bg-white/95 p-1 backdrop-blur dark:border-pine-800 dark:bg-pine-900/95"
				>
					<Tabs.List
						bind:ref={tabsListEl}
						aria-label="Tracks"
						class="h-auto w-full flex-nowrap justify-start gap-1 overflow-x-auto rounded-xl bg-transparent p-1 group-data-horizontal/tabs:h-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
					>
						<Tabs.Trigger
							value="all"
							class="h-auto min-h-11 flex-none gap-1.5 px-3 whitespace-nowrap hover:bg-neutral-100 hover:text-neutral-900 data-active:bg-emerald-100 data-active:text-emerald-950 data-active:hover:bg-emerald-200/80 dark:hover:bg-pine-800 dark:hover:text-white dark:data-active:bg-pine-800 dark:data-active:text-emerald-100 dark:data-active:hover:bg-pine-700"
						>
							All tracks
							<Badge
								variant="secondary"
								class="bg-white/80 text-current dark:bg-pine-950/80"
							>
								{data.tracks.length}
							</Badge>
						</Tabs.Trigger>
						{#each data.tracks as item (item.track.id)}
							<Tabs.Trigger
								value={item.track.id}
								class="h-auto min-h-11 flex-none gap-1.5 px-3 whitespace-nowrap hover:bg-neutral-100 hover:text-neutral-900 data-active:bg-emerald-100 data-active:text-emerald-950 data-active:hover:bg-emerald-200/80 dark:hover:bg-pine-800 dark:hover:text-white dark:data-active:bg-pine-800 dark:data-active:text-emerald-100 dark:data-active:hover:bg-pine-700"
							>
								{item.track.title}
								<Badge
									variant="secondary"
									class="bg-white/80 text-current dark:bg-pine-950/80"
								>
									{item.lessons.length}
								</Badge>
							</Tabs.Trigger>
						{/each}
					</Tabs.List>
				</div>

				<Tabs.Content value="all" class="mt-6">
					<div class="grid gap-4 sm:grid-cols-2">
						{#each data.tracks as item (item.track.id)}
							<Card.Root class="min-w-0">
								<Card.Header>
									<Card.Title role="heading" aria-level={2}>
										<a
											href={"/" + item.track.id}
											class="rounded-md underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
										>
											{item.track.title}
										</a>
									</Card.Title>
									<Card.Description>
										{item.track.languageVersion}
									</Card.Description>
								</Card.Header>
								<Card.Content class="gap-3">
									<div class="flex flex-wrap gap-1.5">
										<Badge variant="secondary">
											<BookOpenIcon aria-hidden="true" />
											{lessonCount(item.lessons.length)}
										</Badge>
										<Badge variant="outline">
											<LayersIcon aria-hidden="true" />
											{moduleCount(item.modules.length)}
										</Badge>
									</div>
									{#if item.error}
										<p
											role="alert"
											class="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
										>
											This track could not be read
											completely: {item.error}
										</p>
									{:else if item.modules.length === 0}
										<p
											class="text-sm text-muted-foreground"
										>
											No modules in this track yet.
										</p>
									{:else}
										<div class="flex flex-wrap gap-1.5">
											{#each item.modules as mod (mod.id)}
												<Badge
													href={"/" +
														item.track.id +
														"/" +
														mod.id}
													variant="secondary"
													class="hover-edge rounded-md h-auto min-h-11 max-w-full justify-start gap-1 py-1.5 pr-2.5 pl-1.5 text-left whitespace-normal"
												>
													<ChevronRightIcon
														class="shrink-0"
														aria-hidden="true"
													/>
													{mod.title}
												</Badge>
											{/each}
										</div>
									{/if}
								</Card.Content>
								<Card.Footer
									class="mt-auto flex flex-wrap gap-2"
								>
									<Button
										class="min-h-11"
										onclick={() =>
											void selectTrack(item.track.id)}
									>
										Browse lessons
										<ArrowRightIcon aria-hidden="true" />
									</Button>
									<Button
										href={"/" + item.track.id}
										variant="outline"
										class="min-h-11"
									>
										Open track
									</Button>
									<DeleteTrackDialog
										trackId={item.track.id}
										trackTitle={item.track.title}
										lessonCount={item.lessons.length}
										label="Delete"
										onDeleted={() => {
											if (activeTrack === item.track.id)
												activeTrack = "all";
										}}
									/>
								</Card.Footer>
							</Card.Root>
						{/each}
					</div>
				</Tabs.Content>

				{#each data.tracks as item (item.track.id)}
					<Tabs.Content value={item.track.id} class="mt-6">
						<Card.Root class="min-w-0">
							<Card.Header>
								<Card.Title
									class="text-lg"
									role="heading"
									aria-level={2}
								>
									<a
										href={"/" + item.track.id}
										class="rounded-md underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
									>
										{item.track.title}
									</a>
								</Card.Title>
								<Card.Description>
									{item.track.languageVersion} · {moduleCount(
										item.modules.length,
									)} · {lessonCount(item.lessons.length)}
								</Card.Description>
								<div
									class="col-span-full mt-2 flex flex-wrap gap-2"
								>
									<Button
										variant="outline"
										class="min-h-11"
										onclick={() =>
											setAllModules(item.track.id, true)}
									>
										Expand all
									</Button>
									<Button
										variant="outline"
										class="min-h-11"
										onclick={() =>
											setAllModules(item.track.id, false)}
									>
										Collapse all
									</Button>
									<Button
										href={"/" + item.track.id}
										class="min-h-11"
									>
										Open track
										<ArrowRightIcon aria-hidden="true" />
									</Button>
									<DeleteTrackDialog
										trackId={item.track.id}
										trackTitle={item.track.title}
										lessonCount={item.lessons.length}
										onDeleted={() => {
											if (activeTrack === item.track.id)
												activeTrack = "all";
										}}
									/>
								</div>
							</Card.Header>
							<Card.Content>
								{#if item.error}
									<p
										role="alert"
										class="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
									>
										This track could not be read completely: {item.error}
									</p>
								{:else if item.modules.length === 0}
									<p class="text-sm text-muted-foreground">
										No modules in this track yet.
									</p>
								{:else}
									<Accordion.Root
										type="multiple"
										value={openModuleIds(item.track.id)}
										onValueChange={(value) =>
											(openModules[item.track.id] =
												value)}
									>
										{#each item.modules as mod (mod.id)}
											{@const moduleLessons =
												item.lessons.filter(
													(lesson) =>
														lesson.moduleId ===
														mod.id,
												)}
											<Accordion.Item value={mod.id}>
												<Accordion.Trigger
													class="min-h-11 px-3 hover:bg-neutral-100 hover:no-underline dark:hover:bg-pine-800/60"
												>
													<span
														class="flex min-w-0 flex-col items-start gap-1 text-left"
													>
														<span
															class="flex flex-wrap items-center gap-2"
														>
															<span
																class="font-medium break-words"
															>
																{mod.title}
															</span>
															<Badge
																variant="secondary"
															>
																{lessonCount(
																	moduleLessons.length,
																)}
															</Badge>
														</span>
														<span
															class="text-xs font-normal text-muted-foreground"
														>
															{mod.outcome}
														</span>
													</span>
												</Accordion.Trigger>
												<Accordion.Content
													class="px-3 [&_a]:no-underline"
												>
													{#if moduleLessons.length === 0}
														<p
															class="text-sm text-muted-foreground"
														>
															No lessons in this
															module yet.
														</p>
													{:else}
														<div
															class="grid gap-1 sm:grid-cols-2"
														>
															{#each moduleLessons as lesson (lesson.lessonId)}
																<Button
																	href={"/learn/" +
																		item
																			.track
																			.id +
																		"/" +
																		lesson.lessonId}
																	variant="ghost"
																	class="h-auto min-h-11 w-full justify-between gap-3 whitespace-normal px-3 py-2 text-left"
																>
																	<span
																		class="min-w-0"
																	>
																		<span
																			class="block text-sm font-medium break-words"
																		>
																			{lesson.title}
																		</span>
																		<span
																			class="block text-xs font-normal text-muted-foreground"
																		>
																			{conceptTitle(
																				item
																					.track
																					.id,
																				lesson.conceptId,
																			)} ·
																			{lesson.minutes}
																			min
																		</span>
																	</span>
																	<ArrowRightIcon
																		class="shrink-0"
																		aria-hidden="true"
																	/>
																</Button>
															{/each}
														</div>
													{/if}
												</Accordion.Content>
											</Accordion.Item>
										{/each}
									</Accordion.Root>
								{/if}
							</Card.Content>
						</Card.Root>
					</Tabs.Content>
				{/each}
			</Tabs.Root>
		{/if}
	{/if}
</main>

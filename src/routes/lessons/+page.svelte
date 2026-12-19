<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const totalLessons = $derived(data.tracks.reduce((sum, item) => sum + item.lessons.length, 0));
</script>

<svelte:head>
	<title>Lessons: Stepwise</title>
	<meta
		name="description"
		content="Every lesson installed in this copy of Stepwise, including tracks and lessons you add with AI."
	/>
</svelte:head>

<main class="mx-auto w-full max-w-3xl min-w-0 px-4 py-10">
	<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Installed lessons</p>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Lessons</h1>
	<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
		Every track and lesson in this copy, including ones you add. {totalLessons}
		{totalLessons === 1 ? 'lesson' : 'lessons'} across {data.tracks.length}
		{data.tracks.length === 1 ? 'track' : 'tracks'}.
		<a
			href="/setup/build#import"
			class="inline-flex min-h-11 items-center rounded-md px-1 font-medium text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
		>
			Add more with any AI
		</a>
	</p>

	{#if data.tracks.length === 0}
		<p class="mt-8 rounded-xl border border-neutral-200 bg-white p-5 text-neutral-600 dark:border-pine-800 dark:bg-pine-900 dark:text-neutral-400">
			No tracks found in the content folder yet. Add one with any AI on the <a href="/setup/build#import" class="font-medium text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Build your own lessons page</a>.
		</p>
	{:else}
		<div class="mt-8 flex flex-col gap-8">
			{#each data.tracks as item (item.track.id)}
				<section aria-labelledby={'track-' + item.track.id} class="min-w-0">
					<div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-neutral-200 pb-2 dark:border-pine-800">
						<h2 id={'track-' + item.track.id} class="text-2xl font-semibold">
							<a
								href={'/' + item.track.id}
								class="rounded-md underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
							>
								{item.track.title}
							</a>
						</h2>
						<p class="text-sm text-neutral-600 dark:text-neutral-400">
							{item.modules.length} {item.modules.length === 1 ? 'module' : 'modules'} · {item.lessons.length}
							{item.lessons.length === 1 ? 'lesson' : 'lessons'}
						</p>
					</div>
					{#if item.error}
						<p role="alert" class="mt-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
							This track could not be read completely: {item.error}
						</p>
					{:else if item.modules.length === 0}
						<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">No modules in this track yet.</p>
					{:else}
						<div class="mt-4 flex flex-col gap-4">
							{#each item.modules as mod (mod.id)}
								{@const moduleLessons = item.lessons.filter((lesson) => lesson.moduleId === mod.id)}
								<section
									aria-labelledby={'module-' + item.track.id + '-' + mod.id}
									class="min-w-0 rounded-xl border border-neutral-200 bg-white p-4 dark:border-pine-800 dark:bg-pine-900"
								>
									<div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
										<h3 id={'module-' + item.track.id + '-' + mod.id} class="text-lg font-semibold">
											<a
												href={'/' + item.track.id + '/' + mod.id}
												class="rounded-md underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
											>
												{mod.title}
											</a>
										</h3>
										<span class="text-xs text-neutral-600 dark:text-neutral-400">
											{moduleLessons.length} {moduleLessons.length === 1 ? 'lesson' : 'lessons'}
										</span>
									</div>
									<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{mod.outcome}</p>
									{#if moduleLessons.length === 0}
										<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">No lessons in this module yet.</p>
									{:else}
										<ul class="mt-3 grid gap-1 sm:grid-cols-2">
											{#each moduleLessons as lesson (lesson.lessonId)}
												<li class="min-w-0">
													<a
														href={'/learn/' + item.track.id + '/' + lesson.lessonId}
														class="flex min-h-11 items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
													>
														<span class="min-w-0 break-words">{lesson.title}</span>
														<span class="shrink-0 text-xs text-neutral-500 no-underline dark:text-neutral-400">
															{lesson.minutes} min
														</span>
													</a>
												</li>
											{/each}
										</ul>
									{/if}
								</section>
							{/each}
						</div>
					{/if}
				</section>
			{/each}
		</div>
	{/if}
</main>
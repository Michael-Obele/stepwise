<script lang="ts">
	import MapDemo from '#lib/components/landing/MapDemo.svelte';
	import { openStartPicker } from '#lib/components/landing/startPicker.svelte.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const trackSentence = $derived.by(() => {
		const titles = data.tracks.map((track) => track.title);
		if (titles.length === 0) return 'Pick a language to start.';
		const list =
			titles.length === 1
				? titles[0]
				: titles.length === 2
					? `${titles[0]} and ${titles[1]}`
					: `${titles.slice(0, -1).join(', ')}, and ${titles.at(-1)}`;
		return `Pick ${list}, or add another language with one AI reply.`;
	});

	const loopSteps = [
		{
			number: '01',
			title: 'See an example',
			copy: 'A short example runs first, with the important lines highlighted.'
		},
		{
			number: '02',
			title: 'Predict the output',
			copy: 'Pick what the code prints. The answer explains why right away.'
		},
		{
			number: '03',
			title: 'Write code',
			copy: 'Fill in the gap or write the code yourself.'
		},
		{
			number: '04',
			title: 'Check locally',
			copy: 'The test runs on your machine and shows the result.'
		}
	];

	const pipeline = [
		{
			label: '01 / Prompt',
			title: 'Copy the build prompt',
			copy: 'Paste it into any AI chat and ask for a Stepwise pack.'
		},
		{
			label: '02 / Paste the reply',
			title: 'Paste the JSON on the build page',
			copy: 'It goes into the matching module, or the module you pick.'
		},
		{
			label: '03 / The track appears',
			title: 'Open the new lesson',
			copy: 'Reading steps work right away. Code steps need a runner profile.'
		}
	];

	const progressCols = [
		{
			title: 'Review due',
			copy: 'Lessons finished more than 7 days ago appear in the dashboard review queue, starting with a predict or recall question.'
		},
		{
			title: 'Test out and exams',
			copy: 'Skip ahead with a test-out probe, or take a timed exam graded on your first try.'
		},
		{
			title: 'Export and import',
			copy: 'One JSON file moves your finished lessons to another browser or device.'
		}
	];
</script>

<svelte:head>
	<title>Stepwise: learn a language by predicting the output</title>
	<meta
		name="description"
		content="Stepwise teaches programming with short lessons. Read the code, predict the output, then run it on your machine. No account is needed, and progress stays in your browser."
	/>
</svelte:head>

<main class="w-full bg-map-page text-map-ink">
	<section aria-labelledby="hero-heading" class="border-b border-map-hair">
		<div
			class="mx-auto grid w-full max-w-[1240px] gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-20 lg:py-18"
		>
			<div class="min-w-0">
				<p class="font-mono text-xs tracking-[0.12em] text-map-accent uppercase">
					{data.totalLessons} lessons · {data.totalModules} modules · {data.tracks.length} tracks
				</p>
				<h1
					id="hero-heading"
					class="mt-5 max-w-[680px] text-[44px] leading-[1.03] font-semibold tracking-[-0.04em] text-map-ink sm:text-[56px] lg:text-[64px]"
				>
					Predict the output.<br /><span class="text-map-accent">Then run it.</span>
				</h1>
				<p class="mt-6 max-w-[520px] text-lg leading-relaxed text-map-muted">
					Stepwise teaches programming with short lessons. Read the code, guess what it prints,
					then run it on your machine. {trackSentence}
				</p>
				<div class="mt-7 flex flex-wrap items-center gap-3.5">
					<Button
						size="lg"
						class="h-12 rounded-md px-5 text-[15px] font-semibold shadow-none"
						onclick={() => openStartPicker()}
					>
						Choose a language →
					</Button>
					<Button
						href="/lessons"
						variant="outline"
						class="h-12 rounded-md border-map-control bg-transparent px-5 text-[15px] font-medium text-map-ink shadow-none hover:bg-map-raised dark:border-map-control dark:bg-transparent dark:hover:bg-map-raised"
					>
						Browse the tracks
					</Button>
				</div>
				<p class="mt-6 font-mono text-xs tracking-[0.02em] text-map-soft">
					No account · Code runs locally · Progress is saved in this browser
				</p>
			</div>

			<aside aria-label="Track index" class="min-w-0">
				<div
					class="grid grid-cols-[minmax(0,1fr)_56px_78px_16px] gap-2 border-t border-b border-map-hair px-3 py-2.5 font-mono text-xs tracking-[0.04em] text-map-soft sm:grid-cols-[minmax(0,1fr)_80px_90px_20px]"
				>
					<span>TRACK</span>
					<span>LESSONS</span>
					<span>STATUS</span>
					<span aria-hidden="true"></span>
				</div>
				{#each data.tracks as track (track.id)}
					<a
						href={`/${track.id}`}
						aria-label={`${track.title} track: ${track.lessons} lessons, ${track.complete ? 'complete' : 'sample pack'}`}
						class="group grid min-h-[62px] grid-cols-[minmax(0,1fr)_56px_78px_16px] items-center gap-2 border-b border-map-hair px-3 py-2.5 transition-colors duration-150 ease-out hover:bg-map-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none sm:grid-cols-[minmax(0,1fr)_80px_90px_20px]"
					>
						<span class="min-w-0">
							<span class="block text-[19px] leading-tight font-semibold text-map-ink">
								{track.title}
							</span>
							<span class="mt-0.5 block font-mono text-xs text-map-soft">
								{track.modules} modules
							</span>
						</span>
						<span class="font-mono text-sm text-map-ink">{track.lessons}</span>
						<span
							class="font-mono text-xs tracking-[0.04em] {track.complete
								? 'text-map-accent'
								: 'text-amber-900 dark:text-amber-300'}"
						>
							{track.complete ? 'COMPLETE' : 'SAMPLE'}
						</span>
						<span
							aria-hidden="true"
							class="text-right text-base text-map-soft transition duration-150 ease-out group-hover:translate-x-0.5 group-hover:text-map-accent"
						>
							→
						</span>
					</a>
				{/each}
				<p class="mt-3 text-[13px] text-map-soft">Pick a language to start.</p>
			</aside>
		</div>

		{#if data.sample}
			<div class="mx-auto w-full max-w-[1240px] px-4 pb-12 sm:px-6 sm:pb-16">
				<MapDemo sample={data.sample} />
			</div>
		{/if}
	</section>

	<section
		id="how"
		aria-labelledby="how-heading"
		class="scroll-mt-24 border-y border-map-line bg-map-band py-14"
	>
		<div class="mx-auto w-full max-w-[1240px] px-4 sm:px-6">
			<div
				class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-10"
			>
				<h2
					id="how-heading"
					class="text-[28px] leading-tight font-semibold tracking-[-0.02em] text-map-ink sm:text-[32px]"
				>
					How one lesson works
				</h2>
				<p class="max-w-[420px] text-base leading-relaxed text-map-muted">
					Predict is the first task in almost every lesson.
				</p>
			</div>
			<div class="mt-7 grid gap-7 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
				{#each loopSteps as step (step.number)}
					<div class="border-t border-map-line pt-4">
						<p class="font-mono text-xs text-map-accent">{step.number}</p>
						<h3 class="mt-2 text-lg font-semibold text-map-ink">{step.title}</h3>
						<p class="mt-2 text-base leading-relaxed text-map-muted">{step.copy}</p>
					</div>
				{/each}
			</div>
			<div class="mt-6">
				<a
					href="/lesson-types"
					class="inline-flex min-h-11 items-center text-sm font-semibold text-map-accent underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-band focus-visible:outline-none"
				>
					All {data.lessonTypeCount} lesson types with live examples →
				</a>
			</div>
		</div>
	</section>

	<section id="local" aria-labelledby="local-heading" class="scroll-mt-24 py-16">
		<div
			class="mx-auto grid w-full max-w-[1240px] gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_560px] lg:items-center lg:gap-16"
		>
			<div class="min-w-0">
				<p class="font-mono text-xs tracking-[0.12em] text-map-accent uppercase">
					Runs on your machine
				</p>
				<h2
					id="local-heading"
					class="mt-3.5 text-[32px] leading-tight font-semibold tracking-[-0.02em] text-map-ink sm:text-4xl"
				>
					Your computer runs the code.
				</h2>
				<p class="mt-4 max-w-[500px] text-base leading-relaxed text-map-muted">
					Install the companion once. It listens on localhost, runs lesson code on your
					computer, and never sends source or output to Stepwise.
				</p>
				<p class="mt-3 max-w-[500px] text-base leading-relaxed text-map-soft">
					No account is needed. Progress stays in this browser. You can also clone the repo and
					run it locally.
				</p>
				<div class="mt-6 flex flex-wrap items-center gap-5">
					<Button
						href="/setup"
						variant="outline"
						class="h-11 rounded-md border-map-control bg-transparent px-4 text-sm font-medium text-map-ink shadow-none hover:bg-map-raised dark:border-map-control dark:bg-transparent dark:hover:bg-map-raised"
					>
						Set up the companion →
					</Button>
					<a
						href="https://github.com/Michael-Obele/stepwise"
						target="_blank"
						rel="noreferrer"
						class="inline-flex min-h-11 items-center text-sm font-semibold text-map-accent underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-page focus-visible:outline-none"
					>
						Run a local copy
					</a>
				</div>
			</div>

			<div
				role="group"
				class="min-w-0 overflow-hidden rounded-xl border border-map-term-line bg-map-term-bg"
				aria-label="Companion terminal example"
			>
				<div
					class="flex h-10 items-center justify-between border-b border-map-term-line px-4 font-mono text-xs"
				>
					<span class="text-map-term-muted">terminal</span>
					<span class="text-map-term-accent">127.0.0.1:18923</span>
				</div>
				<div class="space-y-0 p-5 font-mono text-xs leading-6">
					<p class="break-words whitespace-pre-wrap text-map-term-ink"><span class="text-map-term-accent">$</span> curl -fsSL \</p>
					<p class="pl-4 break-words whitespace-pre-wrap text-map-term-ink">https://raw.githubusercontent.com/Michael-Obele/stepwise/\</p>
					<p class="break-words whitespace-pre-wrap text-map-term-ink">main/static/install-companion.sh | sh</p>
					<p class="text-map-term-accent">✓ companion installed</p>
					<p class="text-map-term-ink">
						<span class="text-map-term-accent">$</span> stepwise-companion
					</p>
					<p class="text-map-term-muted">● listening on 127.0.0.1:18923</p>
				</div>
			</div>
		</div>
	</section>

	<section
		id="any-language"
		aria-labelledby="any-language-heading"
		class="scroll-mt-24 border-y border-map-line bg-map-band py-16"
	>
		<div class="mx-auto w-full max-w-[1240px] px-4 sm:px-6">
			<p class="font-mono text-xs tracking-[0.12em] text-map-accent uppercase">Any language</p>
			<h2
				id="any-language-heading"
				class="mt-3.5 text-[32px] leading-tight font-semibold tracking-[-0.02em] text-map-ink sm:text-4xl"
			>
				Add a language with one AI reply.
			</h2>
			<p class="mt-4 max-w-[560px] text-base leading-relaxed text-map-muted">
				Copy the build prompt into any AI chat. Paste the JSON reply on the build page. The new
				track appears in Stepwise.
			</p>
			<div class="mt-9 grid border-t border-map-line md:grid-cols-3">
				{#each pipeline as step, i (step.label)}
					<div
						class="border-b border-map-hair py-5 md:border-b-0 md:pr-6 {i < pipeline.length - 1
							? 'md:border-r md:border-map-hair'
							: ''}"
					>
						<p class="font-mono text-xs tracking-[0.04em] text-map-accent uppercase">
							{step.label}
						</p>
						<h3 class="mt-2 text-lg font-semibold text-map-ink">{step.title}</h3>
						<p class="mt-1.5 max-w-[320px] text-base leading-relaxed text-map-muted">
							{step.copy}
						</p>
					</div>
				{/each}
			</div>
			<div class="mt-7 flex flex-wrap items-center gap-3">
				<Button
					href="/prompts/build-stepwise-pack.md"
					download
					variant="outline"
					class="h-11 rounded-md border-map-control bg-transparent px-4 text-sm font-medium text-map-ink shadow-none hover:bg-map-raised dark:border-map-control dark:bg-transparent dark:hover:bg-map-raised"
				>
					Download prompt
				</Button>
				<Button
					href="/build-curriculum-skill.md"
					download
					variant="outline"
					class="h-11 rounded-md border-map-control bg-transparent px-4 text-sm font-medium text-map-ink shadow-none hover:bg-map-raised dark:border-map-control dark:bg-transparent dark:hover:bg-map-raised"
				>
					Download skill file
				</Button>
				<a
					href="/setup/build"
					class="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-map-accent underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-band focus-visible:outline-none"
				>
					Open the build page →
				</a>
			</div>
		</div>
	</section>

	<section id="progress" aria-labelledby="progress-heading" class="scroll-mt-24 py-16">
		<div class="mx-auto w-full max-w-[1240px] px-4 sm:px-6">
			<div
				class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-10"
			>
				<h2
					id="progress-heading"
					class="text-[32px] leading-tight font-semibold tracking-[-0.02em] text-map-ink sm:text-4xl"
				>
					Progress is saved in your browser.
				</h2>
				<p class="max-w-[400px] text-base leading-relaxed text-map-muted">
					Finished lessons stay in this browser and move with you when you export them.
				</p>
			</div>
			<div class="mt-7 grid gap-7 md:grid-cols-3 md:gap-8">
				{#each progressCols as col (col.title)}
					<div class="border-t border-map-line pt-4">
						<h3 class="text-lg font-semibold text-map-ink">{col.title}</h3>
						<p class="mt-2 text-base leading-relaxed text-map-muted">{col.copy}</p>
					</div>
				{/each}
			</div>
		</div>
	</section>

	<section aria-labelledby="final-heading" class="bg-map-cta py-16 text-map-cta-ink">
		<div
			class="mx-auto flex w-full max-w-[1240px] flex-col gap-8 px-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:gap-12"
		>
			<div>
				<h2
					id="final-heading"
					class="text-[32px] leading-tight font-semibold tracking-[-0.02em] sm:text-4xl"
				>
					Pick a language and open lesson 1.
				</h2>
				<p class="mt-3 max-w-[520px] text-base leading-relaxed text-map-cta-muted">
					No account is needed, and the first reading steps need no setup.
				</p>
			</div>
			<div class="flex flex-none flex-col items-start gap-3.5">
				<Button
					class="h-13 rounded-md bg-map-cta-button px-6 text-[15px] font-semibold text-map-cta-button-ink shadow-none hover:bg-map-cta-button/90"
					onclick={() => openStartPicker()}
				>
					Choose a language →
				</Button>
				<a
					href="/lessons"
					class="inline-flex min-h-11 items-center text-sm font-semibold text-map-cta-ink underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-map-cta focus-visible:outline-none"
				>
					See all tracks
				</a>
			</div>
		</div>
	</section>
</main>

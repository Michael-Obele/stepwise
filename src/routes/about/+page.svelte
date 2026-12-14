<script lang="ts">
	import SiteFooter from "../../lib/components/landing/SiteFooter.svelte";
	import DemoCard from "../../lib/components/landing/DemoCard.svelte";
	import Reveal from "../../lib/components/landing/Reveal.svelte";
	import TextHighlighter from "../../lib/components/landing/TextHighlighter.svelte";
	import ModuleChart from "../../lib/components/landing/ModuleChart.svelte";
	import StepMixChart from "../../lib/components/landing/StepMixChart.svelte";
	import TrackMinutesChart from "../../lib/components/landing/TrackMinutesChart.svelte";
	import * as Accordion from "../../lib/components/ui/accordion/index.js";
	import { Button } from "../../lib/components/ui/button/index.js";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	type ChartTab = "modules" | "steps" | "minutes";
	const chartTabs: Array<{ id: ChartTab; label: string }> = [
		{ id: "modules", label: "Lessons per module" },
		{ id: "steps", label: "Steps by type" },
		{ id: "minutes", label: "Minutes per track" },
	];
	let activeTab = $state<ChartTab>("modules");

	function onChartTabKeydown(event: KeyboardEvent): void {
		const order = chartTabs.map((t) => t.id);
		const current = order.indexOf(activeTab);
		let nextIndex: number | null = null;
		if (event.key === "ArrowRight")
			nextIndex = (current + 1) % order.length;
		else if (event.key === "ArrowLeft")
			nextIndex = (current - 1 + order.length) % order.length;
		else if (event.key === "Home") nextIndex = 0;
		else if (event.key === "End") nextIndex = order.length - 1;
		else return;
		event.preventDefault();
		const next = order[nextIndex];
		activeTab = next;
		document.getElementById("chart-tab-" + next)?.focus();
	}

	const totalLessons = $derived(data.catalogLessons.length);
	const trackNames = $derived(data.tracks.map((t) => t.title).join(", "));
	// Complete tracks have at least 40 lessons; the rest are sample packs.
	// Derived from the catalog counts already loaded for the charts, so the
	// sentence stays correct as tracks are added or finish.
	const curriculumStatus = $derived.by(() => {
		const joinTitles = (titles: string[]): string => {
			if (titles.length <= 1) return titles[0] ?? "";
			if (titles.length === 2) return titles.join(" and ");
			return titles.slice(0, -1).join(", ") + ", and " + titles.at(-1);
		};
		const countFor = (trackId: string) =>
			data.catalogLessons.filter((l) => l.trackId === trackId).length;
		const completeTitles = data.tracks
			.filter((t) => countFor(t.id) >= 40)
			.map((t) => t.title);
		const starterTitles = data.tracks
			.filter((t) => countFor(t.id) < 40)
			.map((t) => t.title);
		const parts: string[] = [];
		if (completeTitles.length === 1)
			parts.push(completeTitles[0] + " is complete");
		else if (completeTitles.length > 1)
			parts.push(joinTitles(completeTitles) + " are complete");
		if (starterTitles.length === 1) {
			const onlyStarter = data.tracks.find(
				(t) => t.title === starterTitles[0],
			);
			parts.push(
				starterTitles[0] +
					" is a " +
					(onlyStarter ? countFor(onlyStarter.id) : 0) +
					"-lesson sample pack with a runner profile in the app",
			);
		} else if (starterTitles.length > 1)
			parts.push(
				joinTitles(starterTitles) +
					" are sample packs with runner profiles in the app",
			);
		return parts.join(", ");
	});
	// Lessons per module number, per track. catalogLessons moduleId plus the
	// ordered track.modules ids give counts without new load data.
	const moduleChartRows = $derived.by(() => {
		const maxModules = Math.max(
			0,
			...data.tracks.map((t) => t.modules.length),
		);
		return Array.from({ length: maxModules }, (_, i) => ({
			module: String(i + 1),
			values: Object.fromEntries(
				data.tracks.map((t) => [
					t.id,
					data.catalogLessons.filter(
						(l) =>
							l.trackId === t.id && l.moduleId === t.modules[i],
					).length,
				]),
			) as Record<string, number>,
		}));
	});
	const moduleChartTakeaway = $derived(
		data.tracks
			.map(
				(t) =>
					t.title +
					" has " +
					t.modules.length +
					(t.modules.length === 1 ? " module" : " modules"),
			)
			.join(", ") + ".",
	);
	const stepMixTakeaway = $derived.by(() => {
		const totalSteps = data.stepMix.reduce((sum, r) => sum + r.total, 0);
		const groups: Array<{ label: string; value: number }> = [
			{
				label: "Read",
				value: data.stepMix.reduce((s, r) => s + r.read, 0),
			},
			{
				label: "Predict",
				value: data.stepMix.reduce((s, r) => s + r.predict, 0),
			},
			{ label: "Do", value: data.stepMix.reduce((s, r) => s + r.do, 0) },
			{
				label: "Check",
				value: data.stepMix.reduce((s, r) => s + r.check, 0),
			},
			{
				label: "Map it out",
				value: data.stepMix.reduce((s, r) => s + r.map, 0),
			},
			{
				label: "Finish",
				value: data.stepMix.reduce((s, r) => s + r.finish, 0),
			},
		];
		const top = groups.reduce((a, b) => (b.value > a.value ? b : a));
		return (
			totalSteps +
			" steps in all: " +
			data.stepMix.map((r) => r.track + " " + r.total).join(", ") +
			". " +
			top.label +
			" steps are the largest group overall, with " +
			top.value +
			"."
		);
	});
	// Minutes per track module: the server sums by moduleId, ordered here
	// by track.modules; unknown moduleIds are appended, sorted.
	const trackMinutesRows = $derived(
		data.tracks.map((track) => {
			const byModule =
				data.minutesByTrack.find((r) => r.trackId === track.id)
					?.minutesByModule ?? {};
			const orderedIds = [
				...track.modules,
				...Object.keys(byModule)
					.filter((id) => !track.modules.includes(id))
					.sort(),
			];
			const modules = orderedIds.map((moduleId, i) => ({
				moduleId,
				label: "Module " + (i + 1),
				minutes: byModule[moduleId] ?? 0,
			}));
			return {
				trackId: track.id,
				track: track.title,
				total: modules.reduce((sum, m) => sum + m.minutes, 0),
				modules,
			};
		}),
	);
	const trackMinutesTakeaway = $derived(
		trackMinutesRows
			.map(
				(r) =>
					r.track +
					" needs " +
					r.total +
					" minutes in " +
					r.modules.length +
					(r.modules.length === 1 ? " module" : " modules"),
			)
			.join(", ") + ".",
	);

	// FAQ uses the CLI-installed shadcn-svelte Accordion:
	// bunx shadcn-svelte@latest add accordion
	// Docs: https://www.shadcn-svelte.com/docs/components/accordion
	const faqs = [
		{
			q: "Where does my progress go?",
			a: "In this browser only; no account and no server copy. Clearing site data deletes it. Your data at the top of the dashboard exports one JSON backup.",
		},
		{
			q: "Can I skip ahead or take an exam?",
			a: "Some lessons are test-out probes; pass one to skip that concept. Go has a timed exam at a 70 percent pass mark. Few concepts have either today.",
		},
		{
			q: "Can I learn by keyboard or with a screen reader?",
			a: "Work lessons by keyboard: Enter or Space continues, arrow keys move back and forward. Step results announce through live regions. Reduced motion follows your system setting, with an override in Settings.",
		},
	];
</script>

<svelte:head>
	<title>About Stepwise: why it exists</title>
	<meta
		name="description"
		content="Stepwise lessons are drafted by AI, and every shipped sample is compiled and run by a checker before you see it. With the companion or a local copy, code runs on your machine when you learn; a deployed copy without the companion cannot run code steps. Progress stays in your browser."
	/>
</svelte:head>

<main class="mx-auto w-full max-w-6xl px-4">
	<section
		aria-labelledby="about-heading"
		class="scroll-mt-24 pt-12 pb-12 sm:pt-16 sm:pb-16"
	>
		<Reveal>
			<div class="max-w-3xl">
				<p
					class="text-xs font-bold tracking-widest text-emerald-800 uppercase dark:text-emerald-300"
				>
					About Stepwise
				</p>
				<h1
					id="about-heading"
					class="mt-4 text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl"
				>
					Lessons written by AI. Every shipped sample <TextHighlighter>
						checker-proven
					</TextHighlighter> before you see it.
				</h1>
				<p
					class="mt-5 text-lg leading-relaxed text-neutral-600 dark:text-neutral-400"
				>
					Short, machine-checked lessons: predict what code does, run
					it on your machine, then write code that tests check. {totalLessons}
					lessons today. Progress stays in this browser; no account.
				</p>
				<div class="mt-8 flex flex-wrap gap-3">
					<a
						href="/learn/go/01-hello"
						class="inline-flex min-h-11 items-center rounded-md bg-neutral-900 px-6 py-3 font-medium text-white shadow-sm hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
					>
						Start lesson 1
					</a>
					<a
						href="/setup"
						class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-6 py-3 font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500"
					>
						Read the setup page
					</a>
				</div>
			</div>
		</Reveal>
	</section>

	<section
		aria-labelledby="how-made-heading"
		class="scroll-mt-24 border-t my-5 border-neutral-200 pt-12 dark:border-pine-800 sm:pt-16"
	>
		<Reveal>
			<h2
				id="how-made-heading"
				class="text-3xl leading-tight font-semibold text-balance sm:text-4xl"
			>
				How a lesson is made
			</h2>
			<ul
				class="mt-6 max-w-3xl space-y-4 leading-relaxed text-neutral-600 dark:text-neutral-400"
			>
				<li>
					<strong
						class="font-semibold text-neutral-900 dark:text-neutral-100"
					>
						AI drafts.
					</strong> One JSON file per lesson, with steps, code, choices,
					and tests as data.
				</li>
				<li>
					<strong
						class="font-semibold text-neutral-900 dark:text-neutral-100"
					>
						Checker proves.
					</strong> Every shipped sample compiles and passes its tests,
					or it is fixed or dropped.
				</li>
				<li>
					<strong
						class="font-semibold text-neutral-900 dark:text-neutral-100"
					>
						Maintainer previews.
					</strong> The rendered lesson, fixing layout warnings and missing
					steps before publish.
				</li>
			</ul>
		</Reveal>
	</section>

	<section
		aria-labelledby="curriculum-numbers-heading"
		class="scroll-mt-24 border-t my-5 border-neutral-200 pt-12 dark:border-pine-800 sm:pt-16"
	>
		<Reveal>
			<h2
				id="curriculum-numbers-heading"
				class="text-3xl leading-tight font-semibold text-balance sm:text-4xl"
			>
				The curriculum in numbers
			</h2>
			<p
				class="mt-3 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400"
			>
				One chart at a time. Pick what you want to count:
			</p>
		</Reveal>
		<Reveal class="mt-8">
			<!-- svelte-ignore a11y_interactive_supports_focus -- tablist pattern: roving tabindex tabs are focusable, the list itself is not -->
			<div
				role="tablist"
				aria-label="Curriculum charts"
				class="flex flex-wrap gap-3"
				onkeydown={onChartTabKeydown}
			>
				{#each chartTabs as tab (tab.id)}
					<Button
						variant="outline"
						id={"chart-tab-" + tab.id}
						type="button"
						role="tab"
						aria-selected={activeTab === tab.id}
						aria-controls={"chart-panel-" + tab.id}
						tabindex={activeTab === tab.id ? 0 : -1}
						onclick={() => (activeTab = tab.id)}
						class="min-h-11 rounded-md border px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none {activeTab ===
						tab.id
							? 'border-neutral-900 bg-neutral-900 text-white shadow-sm hover:bg-neutral-800 dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200'
							: 'border-neutral-300 text-neutral-600 hover:border-emerald-600 hover:bg-transparent hover:text-neutral-600 dark:border-pine-800 dark:text-neutral-400 dark:hover:border-emerald-500 dark:hover:bg-transparent dark:hover:text-neutral-400'}"
					>
						{tab.label}
					</Button>
				{/each}
			</div>
			{#if activeTab === "modules"}
				<div
					role="tabpanel"
					id="chart-panel-modules"
					aria-labelledby="chart-tab-modules"
					class="mt-6 min-h-[30rem]"
				>
					<ModuleChart
						rows={moduleChartRows}
						tracks={data.tracks}
						takeaway={moduleChartTakeaway}
					/>
				</div>
			{:else if activeTab === "steps"}
				<div
					role="tabpanel"
					id="chart-panel-steps"
					aria-labelledby="chart-tab-steps"
					class="mt-6 min-h-[30rem]"
				>
					<StepMixChart
						rows={data.stepMix}
						takeaway={stepMixTakeaway}
					/>
				</div>
			{:else}
				<div
					role="tabpanel"
					id="chart-panel-minutes"
					aria-labelledby="chart-tab-minutes"
					class="mt-6 min-h-[30rem]"
				>
					<TrackMinutesChart
						rows={trackMinutesRows}
						takeaway={trackMinutesTakeaway}
					/>
				</div>
			{/if}
		</Reveal>
	</section>

	<section
		aria-labelledby="backend-heading"
		class="scroll-mt-24 border-t my-5 border-neutral-200 pt-12 dark:border-pine-800 sm:pt-16"
	>
		<Reveal>
			<h2
				id="backend-heading"
				class="text-3xl leading-tight font-semibold text-balance sm:text-4xl"
			>
				Your machine is the backend
			</h2>
			<ul
				class="mt-6 max-w-3xl space-y-4 leading-relaxed text-neutral-600 dark:text-neutral-400"
			>
				<li>
					<strong
						class="font-semibold text-neutral-900 dark:text-neutral-100"
					>
						Companion first.
					</strong> With a token saved, Run steps try the companion on
					this machine; it can serve a deployed or a local copy, and a
					deployed copy without it cannot run code steps.
				</li>
				<li>
					<strong
						class="font-semibold text-neutral-900 dark:text-neutral-100"
					>
						Local app server second.
					</strong> Serve Stepwise on your own machine and it runs your
					code with your toolchains, no pairing needed.
				</li>
				<li>
					<strong
						class="font-semibold text-neutral-900 dark:text-neutral-100"
					>
						Manual folders third.
					</strong> Edit a starter file, run the check yourself, paste
					the result back; no server needed.
				</li>
			</ul>
			<p class="mt-6">
				<a
					href="/setup"
					class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-6 py-3 font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500"
				>
					Full setup page
				</a>
			</p>
		</Reveal>
	</section>

	<section
		id="any-language"
		aria-labelledby="about-any-heading"
		class="scroll-mt-24 border-t my-5 my-5 border-neutral-200 pt-12 dark:border-pine-800 sm:pt-16"
	>
		<Reveal>
			<h2
				id="about-any-heading"
				class="text-3xl leading-tight font-semibold text-balance sm:text-4xl"
			>
				Any language, honestly
			</h2>
			<ul
				class="mt-6 max-w-3xl space-y-4 leading-relaxed text-neutral-600 dark:text-neutral-400"
			>
				<li>
					<strong
						class="font-semibold text-neutral-900 dark:text-neutral-100"
					>
						Today.
					</strong>
					{totalLessons} lessons across {trackNames}: {curriculumStatus},
					and Go ends in a three-lesson URL shortener project. That is
					the full list.
				</li>
				<li>
					<strong
						class="font-semibold text-neutral-900 dark:text-neutral-100"
					>
						New language.
					</strong>
					Give any AI the
					<a
						href="/build-curriculum-skill.md"
						download
						class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
					>
						build curriculum skill
					</a>; it drafts a pack in the same JSON shape to import on
					your
					<a
						href="/dashboard#import-curriculum"
						class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
					>
						dashboard
					</a>. Reading steps work on import.
				</li>
				<li>
					<strong
						class="font-semibold text-neutral-900 dark:text-neutral-100"
					>
						Limits.
					</strong>
					Code steps need one runner profile for the toolchain, added once
					in the app code by a maintainer; import checks structure only,
					so run <code>content:check</code> in a local copy for
					compile proof. Details on the
					<a
						href="/#any-language"
						class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300"
					>
						home page
					</a>.
				</li>
			</ul>
		</Reveal>
	</section>

	<section
		aria-labelledby="about-demo-heading"
		class="scroll-mt-24 border-t my-5 border-neutral-200 pt-12 dark:border-pine-800 sm:pt-16"
	>
		<Reveal>
			<h2
				id="about-demo-heading"
				class="text-3xl leading-tight font-semibold text-balance sm:text-4xl"
			>
				Try one step now
			</h2>
			<p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">
				A predict step, as most lessons start; no account or setup
				needed.
			</p>
		</Reveal>
		<Reveal class="mt-8 max-w-3xl">
			<DemoCard highlightedCode={data.demoHighlightedCode ?? undefined} />
		</Reveal>
	</section>

	<section
		aria-labelledby="faq-heading"
		class="scroll-mt-24 border-t my-5 border-neutral-200 pt-12 dark:border-pine-800 sm:pt-16"
	>
		<Reveal>
			<h2
				id="faq-heading"
				class="text-3xl leading-tight font-semibold text-balance sm:text-4xl"
			>
				Common questions
			</h2>
		</Reveal>
		<Reveal class="mt-6 max-w-3xl">
			<div
				class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900"
			>
				<div class="rounded-2xl bg-neutral-50 p-2 dark:bg-pine-950">
					<Accordion.Root type="single" value="item-0" class="w-full">
						{#each faqs as faq, i (faq.q)}
							<Accordion.Item
								value={"item-" + i}
								class="border-b border-neutral-200 last:border-b-0 dark:border-pine-800"
							>
								<Accordion.Trigger>{faq.q}</Accordion.Trigger>
								<Accordion.Content>
									<p
										class="pb-4 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400"
									>
										{faq.a}
									</p>
								</Accordion.Content>
							</Accordion.Item>
						{/each}
					</Accordion.Root>
				</div>
			</div>
		</Reveal>
	</section>

	<section
		aria-labelledby="about-cta-heading"
		class="scroll-mt-24 border-t my-5 border-neutral-200 pt-12 dark:border-pine-800 sm:pt-16 pb-12 sm:pb-16"
	>
		<Reveal>
			<h2
				id="about-cta-heading"
				class="text-3xl leading-tight font-semibold text-balance sm:text-4xl"
			>
				Start with one lesson
			</h2>
			<p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">
				Go lesson 1 takes a few minutes.
			</p>
			<div class="mt-6 flex flex-wrap gap-3">
				<a
					href="/learn/go/01-hello"
					class="inline-flex min-h-11 items-center rounded-md bg-neutral-900 px-6 py-3 font-medium text-white shadow-sm hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
				>
					Start lesson 1
				</a>
			</div>
		</Reveal>
	</section>
</main>

<SiteFooter tracks={data.tracks} />

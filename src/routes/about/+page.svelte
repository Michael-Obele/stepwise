<script lang="ts">
	import SiteFooter from '../../lib/components/landing/SiteFooter.svelte';
	import PixelArt from '../../lib/components/landing/PixelArt.svelte';
	import DemoCard from '../../lib/components/landing/DemoCard.svelte';
	import NumberTicker from '../../lib/components/landing/NumberTicker.svelte';
	import Reveal from '../../lib/components/landing/Reveal.svelte';
	import TextHighlighter from '../../lib/components/landing/TextHighlighter.svelte';
	import ScrambleIn from '../../lib/components/landing/ScrambleIn.svelte';
	import ModuleChart from '../../lib/components/landing/ModuleChart.svelte';
	import StepMixChart from '../../lib/components/landing/StepMixChart.svelte';
	import TrackMinutesChart from '../../lib/components/landing/TrackMinutesChart.svelte';
	import * as Accordion from '../../lib/components/ui/accordion/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const totalLessons = $derived(data.catalogLessons.length);
	const totalModules = $derived(data.tracks.reduce((sum, t) => sum + t.modules.length, 0));
	const trackNames = $derived(data.tracks.map((t) => t.title).join(', '));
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
						(l) => l.trackId === t.id && l.moduleId === t.modules[i],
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
					' has ' +
					t.modules.length +
					(t.modules.length === 1 ? ' module' : ' modules'),
			)
			.join(', ') + '.',
	);
	const stepMixTakeaway = $derived.by(() => {
		const totalSteps = data.stepMix.reduce((sum, r) => sum + r.total, 0);
		const groups: Array<{ label: string; value: number }> = [
			{ label: 'Read', value: data.stepMix.reduce((s, r) => s + r.read, 0) },
			{ label: 'Predict', value: data.stepMix.reduce((s, r) => s + r.predict, 0) },
			{ label: 'Do', value: data.stepMix.reduce((s, r) => s + r.do, 0) },
			{ label: 'Check', value: data.stepMix.reduce((s, r) => s + r.check, 0) },
			{ label: 'Map it out', value: data.stepMix.reduce((s, r) => s + r.map, 0) },
			{ label: 'Finish', value: data.stepMix.reduce((s, r) => s + r.finish, 0) },
		];
		const top = groups.reduce((a, b) => (b.value > a.value ? b : a));
		return (
			totalSteps +
			' steps in all: ' +
			data.stepMix.map((r) => r.track + ' ' + r.total).join(', ') +
			'. ' +
			top.label +
			' steps are the largest group overall, with ' +
			top.value +
			'.'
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
				label: 'Module ' + (i + 1),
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
					' needs ' +
					r.total +
					' minutes in ' +
					r.modules.length +
					(r.modules.length === 1 ? ' module' : ' modules'),
			)
			.join(', ') + '.',
	);

	// FAQ uses the CLI-installed shadcn-svelte Accordion:
	// bunx shadcn-svelte@latest add accordion
	// Docs: https://www.shadcn-svelte.com/docs/components/accordion
	const faqs = [
		{
			q: 'Where does my progress go?',
			a: 'Progress saves in this browser only. There is no account and no server copy. Clearing browser data for this site deletes it. Use Settings on the home page to export one JSON file as a backup.'
		},
		{
			q: 'How does my code run?',
			a: 'With a token saved, Run steps try the companion first, then fall back to the app server. Manual exercise folders work with no server at all. A deployed copy without the companion cannot run code steps. See the guide for the three ways.'
		},
		{
			q: 'What happens if a code sample is wrong?',
			a: 'Every shipped sample is checker proven before it ships in the catalog. A sample that fails is fixed or dropped, not shipped. Imported packs are different: dashboard import validates structure only, so run content:check in a local copy for compile proof.'
		},
		{
			q: 'Which languages ship today?',
			a: 'Dart, Go, and Rust ship as complete tracks today. Python ships as a starter pack, with a Python runner profile in the app. Any other language arrives as a generated pack that you import on your dashboard.'
		},
		{
			q: 'Can I skip ahead or take an exam?',
			a: 'Some lessons are test-out probes. Pass a probe and you skip that concept. Go also has a timed exam lesson, with a pass mark of 70 percent. Only a small number of probes and exams ship today, so most concepts have neither.'
		},
		{
			q: 'How do I review finished lessons later?',
			a: 'Your dashboard has a review queue. A finished lesson comes back there after 7 days, so you can run it again instead of starting cold.'
		},
		{
			q: 'Can I learn by keyboard or with a screen reader?',
			a: 'Lessons can be worked through by keyboard: Enter or Space continues, and the arrow keys move back and forward. Step results are announced through live regions for screen readers. Reduced motion is respected too: your system setting applies by default, and you can override it in Settings on the home page.'
		}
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
	<section aria-labelledby="about-heading" class="scroll-mt-24 py-14 sm:py-20">
		<div class="grid items-start gap-10 lg:grid-cols-2">
			<Reveal>
				<p class="text-xs font-bold tracking-widest text-emerald-800 uppercase dark:text-emerald-300">About Stepwise</p>
				<h1 id="about-heading" class="mt-4 text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl">
					Lessons written by AI. Every shipped sample <TextHighlighter>checker-proven</TextHighlighter> before you see it.
				</h1>
				<p class="mt-5 max-w-xl text-lg leading-relaxed text-neutral-600 dark:text-neutral-400">
					Stepwise exists for one reason. You learn best by predicting what code does, then running it yourself. So each lesson is short. You see code work first. You guess what it prints. Then you write code and real tests check it.
				</p>
				<p class="mt-4 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400">
					There are {totalLessons} lessons across {data.tracks.length} tracks today ({trackNames}). Dart, Go, and Rust are complete; Python is a starter pack. Progress stays in your browser. With the companion or a local copy, code runs on your machine and never reaches us; a deployed copy without the companion cannot run code steps. There is no account to make and nothing to upload.
				</p>
				<div class="mt-8 flex flex-wrap gap-3">
					<a href="/learn/go/01-hello" class="inline-flex min-h-11 items-center rounded-full bg-neutral-900 px-6 py-3 font-medium text-white shadow-sm hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200">Start lesson 1</a>
					<a href="/guide" class="inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-6 py-3 font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500">Read the guide</a>
				</div>
			</Reveal>
			<Reveal delay={120}>
				<PixelArt />
			</Reveal>
		</div>

		<Reveal>
			<dl class="mt-12 grid max-w-3xl grid-cols-2 gap-6 sm:grid-cols-4" aria-label="Stepwise in numbers">
				<div>
					<dt class="mt-1 text-sm text-neutral-500 dark:text-neutral-400">Lessons</dt>
					<dd class="text-3xl font-semibold tabular-nums"><NumberTicker value={totalLessons} /></dd>
				</div>
				<div>
					<dt class="mt-1 text-sm text-neutral-500 dark:text-neutral-400">Modules</dt>
					<dd class="text-3xl font-semibold tabular-nums"><NumberTicker value={totalModules} /></dd>
				</div>
				<div>
					<dt class="mt-1 text-sm text-neutral-500 dark:text-neutral-400">Languages</dt>
					<dd class="text-3xl font-semibold tabular-nums"><NumberTicker value={data.tracks.length} /></dd>
				</div>
				<div>
					<dt class="mt-1 text-sm text-neutral-500 dark:text-neutral-400">Accounts</dt>
					<dd class="text-3xl font-semibold tabular-nums"><NumberTicker value={0} /></dd>
				</div>
			</dl>
		</Reveal>
	</section>

	<section aria-labelledby="how-made-heading" class="scroll-mt-24 border-t border-neutral-200 py-20 dark:border-pine-800 sm:py-24">
		<div class="grid gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16 xl:gap-20">
			<div class="lg:sticky lg:top-28 lg:self-start">
				<Reveal>
					<h2 id="how-made-heading" class="text-3xl leading-tight font-semibold text-balance sm:text-4xl"><ScrambleIn text="How a lesson is made" /></h2>
					<p class="mt-4 max-w-md leading-relaxed text-neutral-600 dark:text-neutral-400">Four steps happen before a lesson reaches you. Only the last step is yours.</p>
				</Reveal>
			</div>
			<div class="border-b border-neutral-200 dark:border-pine-800">
				{#each [
					{ n: 'Step 1', t: 'AI drafts the lesson', d: 'An AI model writes the lesson as one JSON file. Steps, code, choices, and tests are all data in that file.' },
					{ n: 'Step 2', t: 'Checker compiles and runs', d: 'A checker compiles every shipped code sample and runs the tests. A sample that fails its own tests is sent back for a fix.' },
					{ n: 'Step 3', t: 'Preview before publish', d: 'The lesson renders in a preview copy of Stepwise. The preview shows warnings for broken layout or a missing step; a maintainer fixes them before keeping the lesson.' },
					{ n: 'Step 4', t: 'You learn', d: 'You predict, run, and write code on your machine. Guesses cost nothing. Tests on your machine check the result.' }
				] as step, i (step.n)}
					<Reveal delay={i * 60}>
						<div class="grid grid-cols-[3.5rem_1fr] gap-x-4 border-t border-neutral-200 py-8 sm:grid-cols-[5rem_1fr] sm:gap-x-8 sm:py-10 dark:border-pine-800">
							<span aria-hidden="true" class="text-4xl leading-none font-semibold tracking-tight text-neutral-300 tabular-nums select-none sm:text-6xl dark:text-pine-800">0{i + 1}</span>
							<div>
								<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">{step.n}</p>
								<h3 class="mt-2 text-xl font-semibold sm:text-2xl">{step.t}</h3>
								<p class="mt-3 max-w-xl leading-relaxed text-neutral-600 dark:text-neutral-400">{step.d}</p>
							</div>
						</div>
					</Reveal>
				{/each}
			</div>
		</div>
	</section>

	<section aria-labelledby="curriculum-numbers-heading" class="scroll-mt-24 border-t border-neutral-200 py-14 dark:border-pine-800">
		<Reveal>
			<h2 id="curriculum-numbers-heading" class="text-2xl font-semibold sm:text-3xl"><ScrambleIn text="The curriculum in numbers" /></h2>
			<p class="mt-3 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400">The three charts below count the shipped catalog: lessons in each module, steps by group, and minutes to finish each track. Every number comes from the same lesson files.</p>
		</Reveal>
		<Reveal class="mt-8">
			<ModuleChart
				rows={moduleChartRows}
				tracks={data.tracks}
				takeaway={moduleChartTakeaway}
			/>
		</Reveal>
		<Reveal class="mt-8">
			<StepMixChart rows={data.stepMix} takeaway={stepMixTakeaway} />
		</Reveal>
		<Reveal class="mt-8">
			<TrackMinutesChart rows={trackMinutesRows} takeaway={trackMinutesTakeaway} />
		</Reveal>
	</section>

	<section aria-labelledby="backend-heading" class="scroll-mt-24 border-t border-neutral-200 py-20 dark:border-pine-800 sm:py-24">
		<Reveal>
			<h2 id="backend-heading" class="text-3xl leading-tight font-semibold text-balance sm:text-4xl"><ScrambleIn text="Your machine is the backend" /></h2>
			<p class="mt-4 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400">With the companion or a local copy, code runs on your machine and never reaches us; a deployed copy without the companion cannot run code steps. With a token saved, code tries the companion first, then the app server; manual exercise folders are the third path. You need one of them working.</p>
		</Reveal>
		<div class="mt-10 grid gap-4 md:grid-cols-3 lg:mt-12">
			<Reveal class="h-full md:col-span-2 md:row-span-2">
				<div class="h-full rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="flex h-full flex-col justify-end rounded-2xl bg-neutral-50 p-6 sm:p-10 dark:bg-pine-950">
						<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Way 1</p>
						<h3 class="mt-3 text-2xl font-semibold sm:text-3xl">Companion, on your machine</h3>
						<p class="mt-3 max-w-lg leading-relaxed text-neutral-600 dark:text-neutral-400">With a token saved, Run and Check steps try the companion first. It listens on this machine only, asks for a pairing token, and can serve a deployed copy or a local copy.</p>
					</div>
				</div>
			</Reveal>
			<Reveal delay={80} class="h-full">
				<div class="h-full rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="h-full rounded-2xl bg-neutral-50 p-6 dark:bg-pine-950">
						<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Way 2</p>
						<h3 class="mt-2 text-lg font-semibold">App server, locally</h3>
						<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Serve Stepwise from your own machine. If no companion answers, that local server runs your code with your toolchains. No pairing step.</p>
					</div>
				</div>
			</Reveal>
			<Reveal delay={160} class="h-full">
				<div class="h-full rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
					<div class="h-full rounded-2xl bg-neutral-50 p-6 dark:bg-pine-950">
						<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Way 3</p>
						<h3 class="mt-2 text-lg font-semibold">Manual exercise folders</h3>
						<p class="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Download an exercise folder, edit the starter file, and run the check command yourself. Paste the result back. No server and no companion needed.</p>
					</div>
				</div>
			</Reveal>
		</div>
		<Reveal>
			<p class="mt-8 text-sm"><a href="/guide" class="inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-5 py-2 font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500">Full setup in the guide</a></p>
		</Reveal>
	</section>

	<section id="any-language" aria-labelledby="about-any-heading" class="scroll-mt-24 border-t border-neutral-200 py-14 dark:border-pine-800">
		<Reveal>
			<h2 id="about-any-heading" class="text-2xl font-semibold sm:text-3xl"><ScrambleIn text="Any language, honestly" /></h2>
			<p class="mt-3 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400">
				Today, {totalLessons} lessons ship across {data.tracks.length} tracks: {trackNames}. Dart, Go, and Rust are complete. Python is a starter pack built through the same import path, with a Python runner profile in the app. That is the full list.
			</p>
			<p class="mt-3 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400">
				The next language works differently. You hand any AI the <a href="/build-curriculum-skill.md" download class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">build curriculum skill</a>, it drafts a pack in the same JSON shape, and you import it on your <a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard</a>. Reading steps work on import. Code steps need one runner profile for that toolchain, added once in the app code by a maintainer; until then reading steps work and code steps wait. Details are on the <a href="/#any-language" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">home page</a>.
			</p>
			<p class="mt-3 max-w-2xl leading-relaxed text-neutral-600 dark:text-neutral-400">The Go track also ends with a project. Three lessons build a URL shortener file by file, with multi-file edits in each lesson, from the store to the handlers to the finished integration.</p>
		</Reveal>
	</section>

	<section aria-labelledby="about-demo-heading" class="scroll-mt-24 border-t border-neutral-200 py-14 dark:border-pine-800">
		<Reveal>
			<h2 id="about-demo-heading" class="text-2xl font-semibold sm:text-3xl">Try one step now</h2>
			<p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">No account and no setup for this one. This is a predict step, and most lessons start with one.</p>
		</Reveal>
		<Reveal class="mt-8 max-w-3xl">
			<DemoCard highlightedCode={data.demoHighlightedCode ?? undefined} />
		</Reveal>
	</section>

	<section aria-labelledby="faq-heading" class="scroll-mt-24 border-t border-neutral-200 py-14 dark:border-pine-800">
		<Reveal>
			<h2 id="faq-heading" class="text-2xl font-semibold sm:text-3xl"><ScrambleIn text="Common questions" /></h2>
		</Reveal>
		<Reveal class="mt-6 max-w-3xl">
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-2 dark:bg-pine-950">
					<Accordion.Root type="single" value="item-0" class="w-full">
						{#each faqs as faq, i (faq.q)}
							<Accordion.Item value={'item-' + i} class="border-b border-neutral-200 last:border-b-0 dark:border-pine-800">
								<Accordion.Trigger>{faq.q}</Accordion.Trigger>
								<Accordion.Content>
									<p class="pb-4 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">{faq.a}</p>
								</Accordion.Content>
							</Accordion.Item>
						{/each}
					</Accordion.Root>
				</div>
			</div>
		</Reveal>
	</section>

	<section aria-labelledby="about-cta-heading" class="scroll-mt-24 border-t border-neutral-200 py-14 dark:border-pine-800">
		<Reveal>
			<h2 id="about-cta-heading" class="text-2xl font-semibold sm:text-3xl">Start with one lesson</h2>
			<p class="mt-2 max-w-2xl text-neutral-600 dark:text-neutral-400">Lesson 1 in Go takes a few minutes. Your progress saves in this browser only.</p>
			<div class="mt-6 flex flex-wrap gap-3">
				<a href="/learn/go/01-hello" class="inline-flex min-h-11 items-center rounded-full bg-neutral-900 px-6 py-3 font-medium text-white shadow-sm hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200">Start lesson 1</a>
				<a href="/guide" class="inline-flex min-h-11 items-center rounded-full border border-neutral-300 px-6 py-3 font-medium hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:hover:border-emerald-500">Read the guide</a>
			</div>
		</Reveal>
	</section>
</main>

<SiteFooter tracks={data.tracks} />

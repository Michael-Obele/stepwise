<script lang="ts">
	import { cn } from '#lib/utils.js';

	const buildPrompt = `Build a Stepwise curriculum pack for me: JSON lesson files I can import into the Stepwise app on my own machine. Follow every rule below exactly. If a rule here conflicts with something you planned, the rule wins.

STEP 0: ASK FIRST, GENERATE NOTHING YET
Before generating anything, ask me these questions in ONE message with your recommendation marked for each, then wait for my answers or a "go" accepting your recommendations:
(1) Mode: (A) new language track, (B) continue an existing track with new modules, (C) deep-dive lesson(s) inside an existing module, (D) exam lesson, (E) mini-game lesson (trace-race / reorder-race / bug-hunt).
(2) Language (for C/D/E name the existing track: dart/go/rust or an imported one).
(3) Scope: exact topics/subtopics to cover, and anything to exclude.
(4) Learner level: complete beginner / knows another language / advanced — affects worked-example depth.
(5) How much: number of lessons or modules and rough minutes each.
(6) For a new language only: toolchain install URL + verify command you found on the official site, and confirm a <track>/README.md with install notes is wanted.
(7) Anything I must not assume?
Then propose the concrete plan (track, modules, concepts with prerequisites, lesson list with titles, and for exam or mini-game modes the recommended time limit and pass mark). Wait for my approval of the plan, then generate.

WHAT STEPWISE IS
Stepwise is a local-first app that teaches programming in short lessons. Each lesson is one JSON file with small steps: read code, predict output, fill in blanks, run code, recap. Lessons live in tracks (one per language) and modules inside tracks. Nothing uploads anywhere: I import your files into my local copy of the app, and they are written only into a local content folder on my machine.

THE FIVE MODES
A. New language track: a new track folder for any language. The import accepts it today. Running code needs a runner profile for that toolchain inside the app later; never claim a new language runs code with zero app changes (see NEW LANGUAGE HONESTY below).
B. Continue an existing track: new module folders in that track, numbered with the next free number. Add each new module id to the track file modules list in teaching position, and include the updated track file in the pack.
C. Deep-dive lesson(s): go deep on one subtopic inside one existing module and one existing concept. Number the lesson file at the highest existing lesson number in that module plus one. Register the lesson id in the module file lessons list directly after that concept's lessons, and include the updated module file in the pack. Prerequisites for a deep-dive are a list with just that concept id, because an earlier lesson already teaches it. To open a genuinely new subtopic area, append a new concept to the module file first (prerequisites chained to existing concepts) and give its first lesson those prerequisites.
D. Exam lesson: a lesson like mode C (or inside a new module) with an exam field (see LESSON FILE FIELDS). Timed, feedback deferred until submission, scored on first attempts.
E. Mini-game lesson: an exam lesson built to one template. Trace-race: a trace and predict chain. Reorder-race: an ordering chain using parsons steps. Bug-hunt: a spot-the-bug chain using spotbug steps. Templates are authoring guidance only; there is no extra schema.

FILE LAYOUT RULES
- Every track id, module id, and lesson id is lowercase kebab case: letters, digits, and single hyphens, starting with a letter or digit. Examples: go, python, 01-basics, 01-hello.
- A track folder holds track.json at its root, a modules folder, and (new language only) a README.md at its root.
- Each module folder holds module.json and a lessons folder of lesson JSON files.
- Paths look like this:
content/<trackid>/track.json
content/<trackid>/README.md (new language packs only)
content/<trackid>/modules/<moduleid>/module.json
content/<trackid>/modules/<moduleid>/lessons/<lessonid>.json
- Ids inside the JSON must match folder and file names exactly. A lesson id matches its file name without the .json ending.
- I copy your files into a folder named content on my machine, so every path you output starts with content/.

TRACK FILE FIELDS
- schema: the number 1
- id: the track id
- title: short display name, like Go or Python
- languageVersion: the version string you measured or verified on the official site, like go1.25.4 linux/amd64
- profile: lowercase kebab runner name, usually the language name plus -run, like go-run or python-run. Minimum 3 characters.
- modules: ordered list of module ids in teaching order

MODULE FILE FIELDS
- schema: the number 1
- id: the module id
- title: short display name
- outcome: one plain sentence saying what the learner can do after this module
- concepts: list of objects with id, title, and prerequisites (concept ids from this same track that must finish first). Concepts must never form a cycle, track-wide.
- lessons: ordered list of lesson ids in teaching order. Only list lessons you actually output in full. For modes C, D, and E this list is how the app learns your new lesson exists, so the updated module file must be in the pack.

LESSON FILE FIELDS
- schema: the number 1
- id: matches the file name
- title: short learner-facing title
- concept: exactly one concept id from the parent module. Never invent a concept id inside a lesson.
- prerequisites: concept ids that must be finished before this lesson unlocks. Rules: for the first lesson of a concept, copy that concept's prerequisites from the module file. For a later lesson in a concept an earlier lesson already teaches, use a list containing just that concept id. Use an empty list only for the very first lesson of a track. Never list the concept this same lesson first teaches.
- minutes: a whole number; aim for 3 to 15.
- steps: aim for 6 to 14 steps, in the sequence order below.
- sources: at least one official documentation URL that really exists (go.dev pages for Go, dart.dev pages for Dart, doc.rust-lang.org book pages for Rust, or the official docs site for a new language). Teach from these pages and paraphrase in your own words. Never copy sentences, examples, or exercise text from them. Official pages only.
- exam: optional, exam and mini-game lessons only. An object with timeLimitMinutes (a number from 1 to 180) and passPercent (a number from 1 to 100). Omit it on normal lessons.

STEP TYPES AND REQUIRED FIELDS
Every step has type and say. Only these fifteen types exist. Do not use other types, and do not add extra fields, because unknown fields are silently ignored and prove nothing.
1. say: type and say only.
2. showCode: type, say, lang (like go, dart, rust, python), code, focus (a list of objects with lines as a two-number list using 1-based line numbers, a note, and an optional goal naming the purpose of the range), and expectedOutput. Always include expectedOutput: the exact trimmed stdout the code prints. The highlights in focus must point at real lines.
3. predict: type, say, lang, code, question, choices (2 to 4 short strings, all different; aim for 2 to 4), answerIndex (zero-based index of the correct choice), whyChosen (one or two sentences), whyOthers (exactly one line per wrong choice, in choice order skipping the correct one). Run the code in your head or with a tool: the correct choice must equal the actual stdout exactly, including spaces.
4. quiz: type, say, question, choices (2 to 4, all different), answerIndex, whyChosen, whyOthers (one line per wrong choice). No code. Every fact the quiz asks about must already be taught by an earlier step in the same lesson.
5. run: type, say, lang, code, expectedOutput, note (one short sentence shown under the output).
6. fill: type, say, code, expectedOutput, blanks. No lang field on fill. The code contains markers like {{blank1}} exactly where the learner picks a word. blanks holds objects, each with id (matching its marker), choices (2 to 4), answerIndex, and why (one sentence). Substituting every correct choice must produce code whose stdout equals expectedOutput exactly.
7. edit: type, say, lang, starter, task (one sentence), solution, tests. Tests is a list with at least one object: name, and files (a map from test file path to full test code). The solution code must pass the tests. The starter code must fail the tests or not compile; a starter that already passes is invalid. Keep the starter function signature identical to the solution except for the body the learner fixes, and make the starter wrong in an instructive way, not a syntax error, unless the lesson is about that error. Test file rules for the shipped languages: Go uses main_test.go in package main calling the learner code directly, with learner code written to main.go. Rust uses a tests folder file starting with use stepwise_tmp followed by the names to import, with learner code written to src/lib.rs. Dart uses a test folder file whose content imports the learner file with a relative import, and learner code written to main.dart (that import is inside the file text, never in the path). Test file paths are always relative and never contain a parent-directory segment.
8. diagram: type, say, caption, visual. visual has kind (one of boxes, flow, stack, timeline), nodes (a list of id and label, optional sub; keep labels to about 6 words), edges (a list of from and to node ids, optional label), start (list of node ids shown highlighted first), and highlights (list of lists of node ids). Node ids are unique. Every edge endpoint is a real node id. Every node appears in at least one highlights list. Optional stageNotes holds one string per highlight advance, parallel to highlights. Optional animate (boolean) transitions between highlights. Authors never give pixel positions; node order in the list sets placement. Use a diagram only when words carry the idea badly.
9. recap: type, say, bullets (at least 3 short lines; aim for 3 to 5), nextConcept (a concept id in this track, or null). Recap must be the last step, unless a closing recall step (type 15) takes its place.
10. parsons: type, say, lang, task, lines (at least 3 objects with id and code; code is one logical line with no newline, indentation included exactly as it should appear), solutionOrder (line ids in correct order), expectedOutput, explanation, and optional normalize, acceptOrders (extra full orders of the same line ids), and distractors (objects with id and why). Joining the solutionOrder lines with newlines must compile, run, and print expectedOutput. The presented order of the lines, restricted to solution lines, must differ from solutionOrder or the task starts solved.
11. order: type, say, question, items (at least 3 objects with id and text), solutionOrder (a permutation of all item ids), explanation. The presented order must differ from the solution. Items must have one unambiguous order taught earlier in the same lesson.
12. match: type, say, question, pairs (at least 2 objects with id, left, right, and optional why), options (the presentation order of all right values, plus any distractors), explanation, and optional distractors (extra right values). Ids, lefts, and rights are all unique. Every pairing must be taught by an earlier step in the same lesson.
13. trace: type, say, lang, code, expectedOutput, frames (at least 2 objects with afterLine, a list of vars with name and value and optional expr and note), questionFrame, questionVar, question, choices (2 to 4), answerIndex, whyChosen, whyOthers, and optional normalize and probeCode. The code itself must run to expectedOutput. The correct choice must equal the named variable's value at the question frame. Wrong choices should differ by one traced step.
14. spotbug: type, say, lang, question, code (at least 2 lines), bugLine (1-based line number of the bug), fixedCode, expectedOutput, explanation, and optional hint and normalize. fixedCode must differ from code only on bugLine, must compile, and must run to expectedOutput. The buggy code must fail to compile or print something else. Prefer a wrong-output bug over a syntax bug unless the lesson is about that error.
15. recall: type, say, mode (choice or text), template (text with at least one marker like {{blank1}}), blanks, nextConcept (a concept id in this track, or null), and optional normalize. Choice mode blanks have id, choices, answerIndex, and why. Text mode blanks have id, accepted (a list of accepted answers), model (which must itself be an accepted answer), and optional hint. Mid-lesson recall counts as a predict-class step; as the last step it replaces recap and carries nextConcept.

SEQUENCE RULE (every lesson, in this order)
1. At least one teach step (showCode or diagram) before any predict-class step. Predict-class means predict, quiz, match, order, trace, and recall when it is not the last step.
2. At least one predict-class step after the first teach step and before the first run step, if the lesson has a run step.
3. At least one do-class step (fill, edit, or parsons). spotbug satisfies no slot; it is enrichment between predict and do.
4. recap as the last step, or recall as the last step in the closing role.
Fade support across a module: early lessons lean on complete examples and fill steps; later lessons use edit steps; the last lesson of a module gives a skeleton starter. Never jump from full examples straight to a blank page inside one lesson.

SAY AND SIZE RULES
- Aim for every say text to be short (under about 60 words), one idea, plain words, written for a learner who was not in our conversation. The hard schema bound is 4000 characters; treat that as a sanity limit, not a target.
- Say may use backtick code spans, bold markers, and dash bullet lines (at most 4). No headings, links, tables, or raw HTML tags. No unmatched backticks or bold markers.
- Every file stays under 100 KB. Realistically, keep each lesson small.

ACCEPTANCE AND META RULES
- Code-bearing steps (showCode with expectedOutput, predict, run, fill, parsons, trace, spotbug) must really compile and print what you claim. If you can run code, run it; if you cannot, trace it very carefully and simplify until the output is certain.
- Optional normalize (trim, sortLines, numericTolerance) and acceptOutputs (run, predict, and fill steps only) follow the app rules: omit them unless the lesson point is order-free or approximate output. For predict with acceptOutputs present, the correct choice text must be one of the accepted outputs.
- Exam field rules: timeLimitMinutes 1 to 180, passPercent 1 to 100, and at least 3 graded steps (predict, quiz, fill, edit, parsons, order, match, trace, spotbug, recall); aim for 5 or more. In the app the exam shows a countdown, hides correctness feedback until submission, scores each graded step on its first submitted answer, passes at or above passPercent (which finishes the lesson), and fails below it (no finish recorded; the learner retries). Timer expiry submits the answers as they stand.
- Lesson and module ids match names. Concept prerequisites never form a cycle. A lesson never requires the concept it first teaches.

NEW LANGUAGE HONESTY RULE
- A brand-new language track (any track id, like python) imports into Stepwise today: track.json, module.json, and lesson files with the layout above are accepted as-is.
- Running code needs a runner profile for that toolchain inside the app. That is a small app code change, not part of your pack, so never claim a new language runs code with zero app changes.
- Also output a README.md at the track root for a new language track. It must contain the official toolchain install URL, the verify command and what its output looks like, and one sentence saying code steps need a runner profile in the app before they run. The import writes this file to disk and the app ignores it.
- If you build a new language track, still set profile to the intended name like python-run, write all steps normally, and add one line at the very end of your reply saying the track imports now and its code steps stay unverified until a runner profile for that language is added in the app. Reading, predict, quiz, fill, diagram, match, order, trace, and recall steps work without a runner; run and edit steps will say no runner yet.
- For Dart, Go, and Rust tracks, profiles dart-run, go-run, and rust-run already exist, so code steps are verified by compiling and running.

SELF-CHECK BEFORE YOU OUTPUT (simulate or run every item; fix failures and recheck, at most 3 repair rounds per lesson, then omit that lesson from the module list and say so in the opening line)
1. JSON parses. Every required field present. No extra fields. Types exactly as listed above.
2. Ids match file and folder names. Lesson concept exists in its module. Prerequisites follow the rules above and reference real concepts. Concept graph has no cycle.
3. Sequence rule holds. Recap is last, or a closing recall is last.
4. Say rules hold: short, one idea, balanced markers, no headings, links, or HTML tags.
5. Choices are unique, answerIndex is in range, whyOthers count equals choices minus 1. The same integrity holds per type: parsons orders are exact permutations and the presented order is not already solved; order and match sets are exact permutations with unique ids and texts; trace frames are increasing and the correct choice equals the traced value; spotbug fixedCode differs only on bugLine; recall markers match blank ids exactly once and text models are themselves accepted answers.
6. Every verified output is the real stdout: showCode expectedOutput, predict correct choice, run expectedOutput, completed fill code, assembled parsons program, trace code, and spotbug fixedCode all print their claimed output when actually run.
7. Edit: solution passes tests and starter fails them. If you have a code tool, actually run both. If you cannot run code, trace both by hand carefully and prefer simple tests with one clear assertion path.
8. Exam lessons: field ranges hold and at least 3 graded steps are present.
9. Sources URLs are official pages that exist. No copied prose anywhere; teach in your own words and link the docs.
10. File sizes are small (under 100 KB each).

OUTPUT FORMAT (only after the plan is approved)
Reply with only this, and nothing else except the import steps at the very end:
1. One short line naming the mode, track, and module you built, and naming any lesson you omitted after 3 repair rounds.
2. A file tree showing every file path, one per line, like the layout example above, including updated track or module files for modes B, C, D, and E.
3. For each file in the tree, a heading with its exact path, then the complete contents in a fenced code block (tagged json for JSON files). No explanations between files. No partial JSON. No code in any other language.
4. At the very end, the import steps for me: open the dashboard import section in the local app, pair the companion, and upload the files; they are written into my local content folder. Then reload the app. On a locally served copy the new lessons appear at once; on a statically deployed copy a rebuild and redeploy is needed, which is a maintainer step. Say this plainly in the import steps.
If you cannot finish a lesson to the rules above, leave that lesson out of the module list and say so in the one opening line.
Do not start generating. Begin with STEP 0: ask the seven intake questions in one message with your recommendations marked, then wait for my answers or a go.`;

	let promptBox = $state<HTMLTextAreaElement | undefined>(undefined);
	let promptCopied = $state(false);

	// Guide subnav scroll-spy. The sticky SiteNav is 56px (top-14 offset
	// below) plus this subnav row (py-2 around min-h-11 links, about 61px),
	// so the 1px activation line sits at 120-121px, just under both bars.
	// Active pill pairs with aria-current="true" (never colour alone);
	// light emerald-800 on emerald-50 is 7.29:1, dark emerald-200 on
	// pine-800 #1d3a2f is 9.64:1.
	const GUIDE_SECTION_IDS = [
		'install',
		'downloads',
		'import',
		'companion',
		'manual',
		'progress',
		'build-with-ai',
		'troubleshooting'
	];
	const GUIDE_ACTIVE_PILL =
		'rounded-full bg-emerald-50 font-medium text-emerald-800 hover:bg-emerald-50 hover:text-emerald-800 dark:bg-pine-800 dark:text-emerald-200 dark:hover:bg-pine-800 dark:hover:text-emerald-200';
	let activeGuideSection = $state<string | null>(null);

	$effect(() => {
		const initial = window.location.hash.replace(/^#/, '');
		activeGuideSection = GUIDE_SECTION_IDS.includes(initial) ? initial : null;
		const onEntries: IntersectionObserverCallback = (entries) => {
			// 1px activation line just under the sticky bars: only a
			// section crossing that line reports isIntersecting.
			// Exits are ignored, so the last active section stays
			// highlighted across gaps between sections. If several
			// intersect in one callback, the one with the greatest
			// top at or above the line (120px) wins, else the first.
			const intersecting = entries.filter((entry) => entry.isIntersecting);
			if (intersecting.length === 0) return;
			const byTopDesc = [...intersecting].sort(
				(a, b) => b.boundingClientRect.top - a.boundingClientRect.top
			);
			const winner =
				byTopDesc.find((entry) => entry.boundingClientRect.top <= 120) ?? intersecting[0];
			if (winner) activeGuideSection = winner.target.id;
		};
		// CSS calc inside rootMargin is not reliably accepted, so build
		// the 1px band (120..121px) in plain pixels from the current
		// viewport height, and recreate the observer on resize.
		let observer: IntersectionObserver | undefined;
		const start = () => {
			observer?.disconnect();
			const margin = `-120px 0px ${-(window.innerHeight - 120 - 1)}px 0px`;
			observer = new IntersectionObserver(onEntries, { rootMargin: margin, threshold: 0 });
			for (const id of GUIDE_SECTION_IDS) {
				const el = document.getElementById(id);
				if (el) observer.observe(el);
			}
		};
		start();
		window.addEventListener('resize', start);
		return () => {
			window.removeEventListener('resize', start);
			observer?.disconnect();
		};
	});

	async function copyPrompt(): Promise<void> {
		try {
			await navigator.clipboard.writeText(buildPrompt);
			promptCopied = true;
		} catch {
			promptCopied = false;
			if (promptBox) {
				promptBox.focus();
				promptBox.select();
			}
		}
	}
</script>

<svelte:head>
	<title>Set up Stepwise on your machine</title>
	<meta
		name="description"
		content="Install Bun, Dart, Go, and Rust, run Stepwise locally, and choose how lesson code runs: app server, companion, or manual exercise folders."
	/>
</svelte:head>

<div
	class="sticky top-14 z-30 hidden border-b border-neutral-200 bg-white/80 backdrop-blur md:block dark:border-pine-800 dark:bg-pine-950/80"
>
	<nav aria-label="Guide sections" class="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-1 px-4 py-2">
		<a href="#install" aria-current={activeGuideSection === 'install' ? 'true' : undefined} onclick={() => (activeGuideSection = 'install')} class={cn('inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'install' && GUIDE_ACTIVE_PILL)}>Install</a>
		<a href="#downloads" aria-current={activeGuideSection === 'downloads' ? 'true' : undefined} onclick={() => (activeGuideSection = 'downloads')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none sm:px-3 dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'downloads' && GUIDE_ACTIVE_PILL)}>Downloads</a>
		<a href="#import" aria-current={activeGuideSection === 'import' ? 'true' : undefined} onclick={() => (activeGuideSection = 'import')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none sm:px-3 dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'import' && GUIDE_ACTIVE_PILL)}>Add a language</a>
		<a href="#companion" aria-current={activeGuideSection === 'companion' ? 'true' : undefined} onclick={() => (activeGuideSection = 'companion')} class={cn('inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'companion' && GUIDE_ACTIVE_PILL)}>Companion</a>
		<a href="#manual" aria-current={activeGuideSection === 'manual' ? 'true' : undefined} onclick={() => (activeGuideSection = 'manual')} class={cn('inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'manual' && GUIDE_ACTIVE_PILL)}>Manual folders</a>
		<a href="#progress" aria-current={activeGuideSection === 'progress' ? 'true' : undefined} onclick={() => (activeGuideSection = 'progress')} class={cn('inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'progress' && GUIDE_ACTIVE_PILL)}>Progress</a>
		<a href="#build-with-ai" aria-current={activeGuideSection === 'build-with-ai' ? 'true' : undefined} onclick={() => (activeGuideSection = 'build-with-ai')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none sm:px-3 dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'build-with-ai' && GUIDE_ACTIVE_PILL)}>Build with AI</a>
		<a href="#troubleshooting" aria-current={activeGuideSection === 'troubleshooting' ? 'true' : undefined} onclick={() => (activeGuideSection = 'troubleshooting')} class={cn('inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 text-sm text-neutral-600 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none sm:px-3 dark:text-neutral-400 dark:hover:text-neutral-100', activeGuideSection === 'troubleshooting' && GUIDE_ACTIVE_PILL)}>Troubleshooting</a>
	</nav>
</div>

<main class="mx-auto w-full max-w-3xl px-4 py-10">
	<p class="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Setup guide</p>
	<h1 class="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Set up Stepwise on your machine</h1>
	<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
		Stepwise runs no code on a lesson server. Your machine runs it. This page takes about ten minutes: install Bun, install one or
		more language toolchains, start the app, then pick how code runs.
	</p>
	<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">
		You do not need all three toolchains. Install the language you want to learn first. Lessons that do not run code work with no
		toolchain at all.
	</p>

	<section id="install" aria-labelledby="start-heading" class="mt-12 scroll-mt-24">
		<h2 id="start-heading" class="text-2xl font-semibold">Step 0: No clone needed</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Open this site in your browser and learn. To run lesson code, install Bun and one language toolchain from the official links below,
			download the companion file, run it on your machine, and pair it in any lesson step that runs code. That is the whole setup.
			You never need to clone a repo unless you want to serve the whole app yourself; that optional path is further down this page.
		</p>
		<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>Install Bun, then install Dart, Go, or Rust; you only need the language you want to learn first.</li>
			<li>Download <a href="/downloads/stepwise-companion.mjs" download class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">stepwise-companion.mjs</a> and run <code class="font-mono">bun stepwise-companion.mjs</code>. It listens on this machine only and prints a pairing token.</li>
			<li>Open any Run or Check step, paste the token in its Companion section, save, and check the connection.</li>
			<li>Learn. Progress stays in this browser; no account, nothing uploaded.</li>
		</ol>
	</section>

	<section id="downloads" aria-labelledby="downloads-heading" class="mt-12 scroll-mt-24">
		<h2 id="downloads-heading" class="text-2xl font-semibold">Downloads</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Everything you need, each with what it is for. The companion and the skill are single files; the rest go to official installers.</p>
		<div class="mt-6 flex flex-col gap-4">
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Stepwise companion (single file)</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">A small program that runs lesson code on your machine for a deployed copy of this site. Needs the Bun runtime. Run it, copy the pairing token it prints, and paste that token into a lesson Companion section.</p>
					<h4 class="mt-4 font-medium">One-command install</h4>
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Linux/macOS:</p>
					<pre class="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>curl -fsSL https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.sh | sh</code></pre>
					<p class="mt-3 text-sm text-neutral-600 dark:text-neutral-400">Windows PowerShell:</p>
					<pre class="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>irm https://raw.githubusercontent.com/Michael-Obele/stepwise/main/static/install-companion.ps1 | iex</code></pre>
					<p class="mt-3 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">This needs <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Bun</a> first.</p>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">The installer prints your pairing token and writes the config with mode 0600.</p>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Run it again any time. Re-running keeps your token.</p>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">If your site origin says <code class="font-mono">origin-not-allowed</code>, add that exact origin to <code class="font-mono">allowedOrigins</code> in the config file it prints, then restart the companion.</p>
					<p class="mt-2 text-sm"><a href="/downloads/stepwise-companion.mjs" download class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Download stepwise-companion.mjs</a></p>
					<pre class="mt-2 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>bun stepwise-companion.mjs</code></pre>
				</div>
			</div>
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Build-curriculum skill</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">The portable skill that teaches any coding agent how to build a new Stepwise track or lessons. Give the file to your agent, or use the copyable prompt in <a href="#build-with-ai" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Build lessons with any AI</a> below.</p>
					<p class="mt-2 text-sm"><a href="/build-curriculum-skill.md" download class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Download build-curriculum-skill.md</a></p>
				</div>
			</div>
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Bun</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">The JavaScript runtime that runs the companion file. Install it from <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">bun.sh</a>, then verify with the command below.</p>
					<pre class="mt-2 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>bun --version</code></pre>
				</div>
			</div>
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Dart, Go, and Rust toolchains</h3>
					<p class="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Install the language you want to learn from its official page: <a href="https://dart.dev/get-dart" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Dart</a>, <a href="https://go.dev/doc/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Go</a>, or <a href="https://www.rust-lang.org/tools/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Rust</a>. Then run its verify command.</p>
					<pre class="mt-2 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>dart --version
go version
cargo --version</code></pre>
					<p class="mt-2 text-sm text-neutral-500 dark:text-neutral-400">A version line from the one you installed means it is ready. Full notes are in <a href="#toolchains" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Install a language toolchain</a> below.</p>
				</div>
			</div>
		</div>
	</section>

	<section id="import" aria-labelledby="import-heading" class="mt-12 scroll-mt-24">
		<h2 id="import-heading" class="text-2xl font-semibold">Add a language or new lessons</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">This starts here, from the onboarding page. No clone needed:</p>
		<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>Copy the prompt or download the skill from <a href="#build-with-ai" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Build lessons with any AI</a>, and give it to any AI chat or coding agent.</li>
			<li>The AI returns a curriculum pack: a folder of JSON files (and a README for a new language).</li>
			<li>Open the <a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard import section</a>, pair the companion, and upload the files. They are written only into a local content folder on your machine.</li>
			<li>Single lessons and exam lessons import the same way into existing tracks: include the updated module file (module.json) in the pack so the app registers the new lesson in its module.</li>
			<li>Reload the app. On a locally served copy the new lessons appear at once; on a statically deployed copy a rebuild and redeploy is needed, which is a maintainer step.</li>
		</ol>
	</section>

	<section aria-labelledby="clone-heading" class="mt-12">
		<h2 id="clone-heading" class="text-2xl font-semibold">Run the whole app yourself (optional)</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">Only if you want to serve Stepwise from your own machine, develop lessons against the checker, or add a runner profile. Following Step 0 above is enough to learn. Clone path:</p>

		<h3 class="mt-6 font-medium">Install Bun</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Download the installer for your system from <a href="https://bun.sh" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">bun.sh</a>,
			then check it works:
		</p>
		<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>bun --version</code></pre>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Any recent Bun version works. The command prints a version number such as 1.4.5.</p>

		<h3 class="mt-6 font-medium">Clone the repo and install packages</h3>
		<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>git clone https://github.com/Michael-Obele/stepwise.git
cd stepwise
bun install</code></pre>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
			You need Git for the clone step. If you do not have Git, download the repo as a ZIP from
			<a href="https://github.com/Michael-Obele/stepwise" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">github.com/Michael-Obele/stepwise</a>
			and unzip it.
		</p>
	</section>

	<section id="toolchains" aria-labelledby="toolchains-heading" class="mt-12 scroll-mt-24">
		<h2 id="toolchains-heading" class="text-2xl font-semibold">2. Install a language toolchain</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Install at least one. Each link goes to the official install page for that language. After installing, run the verify
			command in a new terminal. A version line means the tool is on your PATH.
		</p>

		<div class="mt-6 flex flex-col gap-4">
			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Dart</h3>
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://dart.dev/get-dart" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dart.dev/get-dart</a>
					</p>
					<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>dart --version</code></pre>
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">Dart SDK version:</code>, for example Dart SDK version: 3.8.0 (stable) on your platform.</p>
				</div>
			</div>

			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Go</h3>
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://go.dev/doc/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">go.dev/doc/install</a>
					</p>
					<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>go version</code></pre>
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: <code class="font-mono">go version go1.25.x linux/amd64</code>. The last part changes with your system.</p>
				</div>
			</div>

			<div class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm dark:border-pine-800 dark:bg-pine-900">
				<div class="rounded-2xl bg-neutral-50 p-4 sm:p-5 dark:bg-pine-950">
					<h3 class="font-medium">Rust (through Cargo)</h3>
					<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
						Install from <a href="https://www.rust-lang.org/tools/install" target="_blank" rel="noreferrer" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">rust-lang.org/tools/install</a>
					</p>
					<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>cargo --version</code></pre>
					<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Expected shape: a line starting with <code class="font-mono">cargo</code>, for example cargo 1.89.0 (a1fdb2bdc 2025-06-15).</p>
				</div>
			</div>
		</div>
	</section>

	<section aria-labelledby="run-heading" class="mt-12">
		<h2 id="run-heading" class="text-2xl font-semibold">3. Run the app</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			In the repo folder, start the dev server and open the address it prints:
		</p>
		<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>bun run dev --port 5200 --host 127.0.0.1</code></pre>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
			Then open <a href="http://127.0.0.1:5200" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">http://127.0.0.1:5200</a>.
			Port 5200 is the port this project uses by default in its docs. If that port is busy, pick another one, for example 5201, and
			open that address instead. Keep the terminal running while you learn.
		</p>
	</section>

	<section aria-labelledby="run-code-heading" class="mt-12">
		<h2 id="run-code-heading" class="text-2xl font-semibold">4. Run code three ways</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Every Run or Check step tries these paths in order. You only need one of them working.
		</p>

		<h3 class="mt-6 font-medium">Way 1: the app server, running locally</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			When you serve Stepwise from your own machine with the command above, the app server on that machine runs your code with
			the toolchains from step 2. No pairing step. This only works when the page you open is served by that local dev server.
		</p>

		<h3 id="companion" class="mt-6 scroll-mt-24 font-medium">Way 2: the companion, for a deployed copy</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			If you open Stepwise from a deployed site, a small program on your machine runs the code instead. It listens on
			127.0.0.1 only. To pair it:
		</p>
		<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>Run the companion: from the download above, run <code class="font-mono">bun stepwise-companion.mjs</code> in a folder that holds your content, or in a repo clone run <code class="font-mono">bun run companion</code>. Leave it running.</li>
			<li>On the first run it creates <code class="font-mono">~/.config/stepwise/companion.json</code> and prints a pairing token, a port (default 18923), and the config path. Copy the token from that terminal output. On later runs the token stays in the config file.</li>
			<li>Open any lesson step that runs code, open its Companion section, paste the token, set the port if your config uses a different one, then choose Save token and Check connection.</li>
			<li>With a token saved, Run and Check try the companion first and fall back to the app server.</li>
		</ol>
		<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
			Keep the token on your machine. It is the only thing stopping other pages on your machine from asking the companion to run code.
		</p>

		<h3 id="manual" class="mt-6 scroll-mt-24 font-medium">Way 3: manual exercise folders</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Edit steps can give you a downloadable exercise folder: starter code, the visible tests, and a README with the check
			command for that language (<code class="font-mono">dart test</code>, <code class="font-mono">go test ./...</code>, or
			<code class="font-mono">cargo test</code>). Unzip it, edit the starter file, run the check in that folder, then paste the
			result back in the lesson as your own attested result. This path needs no server and no companion, just the toolchain.
		</p>
	</section>

	<section id="progress" aria-labelledby="progress-heading" class="mt-12 scroll-mt-24">
		<h2 id="progress-heading" class="text-2xl font-semibold">5. Progress</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			There are no accounts. Finished lessons, answers, and settings save in this browser only (IndexedDB storage on this
			machine, for this site). Clearing browser data for the site deletes them.
		</p>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			To keep a backup or move to another browser, use Settings on the home page: Export progress downloads one JSON file, and
			Import progress reads that file back. Import replaces current progress after you confirm, so export first if unsure.
		</p>
	</section>

	<section id="build-with-ai" aria-labelledby="build-with-ai-heading" class="mt-12 scroll-mt-24">
		<h2 id="build-with-ai-heading" class="text-2xl font-semibold">6. Build lessons with any AI</h2>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			You can grow Stepwise yourself. Give any AI this contract, let it draft lesson files, check them, then import the pack on your
			<a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard</a>.
			Everything stays on your machine; the import writes only into a local content folder.
		</p>
		<ol class="mt-3 list-decimal space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>Copy or download the prompt below (or download the skill file) and paste it into any web chat or coding agent. The prompt asks before it builds: it puts seven questions in one message (mode, language, scope, level, amount, new-language setup, and anything not to assume), each with a recommendation, then proposes a plan for your approval. Only then does it generate files.</li>
			<li>The AI returns a file tree with full JSON contents. Save each file under a local <code class="font-mono">content/</code> folder, keeping its exact path.</li>
			<li>Import the files on the <a href="/dashboard#import-curriculum" class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">dashboard import section</a>, or copy them into <code class="font-mono">./content</code> by hand and run <code class="font-mono">bun run content:check</code>.</li>
			<li>Fix anything the checker reports, reload the app, and the new lessons appear.</li>
		</ol>
		<ul class="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-neutral-600 dark:text-neutral-400">
			<li>Stepwise ships complete Dart, Go, and Rust tracks today. The home page counts lessons from the content files, so the number there never goes stale.</li>
			<li>Five modes: (A) a new language track, (B) new modules in an existing track, (C) a deep-dive lesson that goes deep on one part of a language inside an existing module, (D) an exam lesson, and (E) a mini-game lesson.</li>
			<li>A deep-dive lesson imports with its updated module file, so it lands inside the module and concept chain you named.</li>
			<li>An exam lesson is timed and hides feedback until you submit; the score counts your first attempt on each graded step, and passing finishes the lesson. Mini-games are exam lessons built from trace steps (trace race), ordering steps (reorder race), or bug-spotting steps (bug hunt).</li>
			<li>A generated pack can add a track for any language today, and the import accepts it.</li>
			<li>Code steps run only once a runner profile for that toolchain exists in the app; until then the track imports, reading and quiz steps work, and run steps say no runner yet.</li>
		</ul>
		<p class="mt-3 leading-relaxed text-neutral-600 dark:text-neutral-400">
			With a coding agent in a repo clone, use the portable skill instead; it carries the same contract plus the exact checker workflow. Download it here:
			<a href="/build-curriculum-skill.md" download class="text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">build-curriculum-skill.md</a>
		</p>

		<h3 class="mt-6 font-medium">Copyable prompt for any AI</h3>
		<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Fill in the request at the end of the prompt before pasting. If the copy button fails, the box is selected so you can copy it by hand.</p>
		<label for="build-prompt" class="sr-only">Prompt for building a Stepwise curriculum pack</label>
		<textarea
			id="build-prompt"
			bind:this={promptBox}
			readonly
			rows={14}
			value={buildPrompt}
			class="mt-3 w-full rounded-xl border border-neutral-300 bg-white p-4 font-mono text-xs leading-relaxed focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900 dark:text-neutral-100"
		></textarea>
		<div class="mt-2 flex flex-wrap items-center gap-3">
			<button
				type="button"
				onclick={() => void copyPrompt()}
				class="inline-flex min-h-11 items-center rounded-lg bg-neutral-900 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:bg-neutral-100 dark:text-neutral-900"
			>Copy prompt</button>
			<a href="/prompts/build-stepwise-pack.md" download class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 px-4 py-2 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800">Download prompt</a>
			{#if promptCopied}<p class="text-sm text-emerald-800 dark:text-emerald-300" aria-live="polite">Prompt copied. Paste it into any AI chat or coding agent.</p>{/if}
		</div>
	</section>

	<section id="troubleshooting" aria-labelledby="troubleshooting-heading" class="mt-12 scroll-mt-24">
		<h2 id="troubleshooting-heading" class="text-2xl font-semibold">7. Troubleshooting</h2>

		<h3 class="mt-6 font-medium">The dev port is busy</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Start the server on a free port and open that address:
		</p>
		<pre class="mt-3 overflow-x-auto rounded-xl bg-neutral-900 px-4 py-3 font-mono text-sm text-neutral-100"><code>bun run dev --port 5201 --host 127.0.0.1</code></pre>

		<h3 class="mt-6 font-medium">A lesson says the tool is missing</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			That state means the program trying to run your code (the local app server or the companion) cannot find the Dart, Go, or
			Cargo binary on its PATH. Install the toolchain from step 2, open a new terminal so PATH updates, then restart the dev
			server or companion. Steps that do not run code still finish without the tool.
		</p>

		<h3 class="mt-6 font-medium">The companion says origin-not-allowed</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			The companion only answers browser origins listed in its config file. Edit <code class="font-mono">~/.config/stepwise/companion.json</code>,
			add the exact origin of the page you opened to <code class="font-mono">allowedOrigins</code> (for example
			<code class="font-mono">"http://127.0.0.1:5200"</code>), save, then restart the companion. The error message names the origin it refused.
		</p>

		<h3 class="mt-6 font-medium">The companion token does not work</h3>
		<p class="mt-2 leading-relaxed text-neutral-600 dark:text-neutral-400">
			Copy the token again. It is printed on the first companion run and stored in
			<code class="font-mono">~/.config/stepwise/companion.json</code>. Check the port matches that file too (default 18923), then save again in the lesson.
		</p>
	</section>

	<footer class="mt-16 border-t border-neutral-200 pt-6 dark:border-pine-800">
		<p class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-neutral-600 dark:text-neutral-400">
			<span class="font-semibold text-neutral-900 dark:text-neutral-100">Stepwise</span>
			<a href="/" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Home</a>
			<a href="https://github.com/Michael-Obele/stepwise" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center text-emerald-800 underline focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">GitHub repo</a>
		</p>
		<p class="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Progress stays in your browser. No accounts.</p>
	</footer>
</main>
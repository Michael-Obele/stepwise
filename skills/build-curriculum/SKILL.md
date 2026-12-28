---
name: build-stepwise-curriculum
description: Use when the user wants to add a language track or new modules and lessons to Stepwise, the local-first Dart, Go, Rust, and Python learning app, by pasting one stepwise-add JSON reply into Stepwise on the user's own machine — new tracks, continued tracks, deep-dive lessons, exam lessons, and mini-game lessons, always starting with a batched intake of questions before generating anything.
---

# Build Stepwise lessons with stepwise-add

Stepwise is a local-first learning app: short lessons teach programming by running code on the learner's own machine.
The primary hand-off is one `stepwise-add` JSON object: paste the AI reply into Stepwise and the app writes the local content files. Writing the content files directly into a clone is still fine with repo access. No app code changes are needed to add lessons to an existing track, or a whole new track.
Nothing is uploaded to a Stepwise server: the paste imports into the local app on the user's machine. Never ask the user to paste an existing `track.json` or `module.json`; the app already knows the tracks and derives the updates.

## Where the contract lives

Read these first, in this order. If you can browse or clone, use the repo. If not, the prompt on the setup page carries the same contract in full.

1. Authoring guide: `content/AUTHORING.md` in the repo, or https://github.com/Michael-Obele/stepwise/blob/main/content/AUTHORING.md
2. Schema (source of truth for every field): `src/lib/content/schema.ts`, or https://github.com/Michael-Obele/stepwise/blob/main/src/lib/content/schema.ts
3. One existing track for shape and voice: `content/go/modules/01-basics/module.json` and one lesson beside it under `content/go/modules/01-basics/lessons/`
4. Runner profiles: `src/lib/runner/profiles.ts` (which toolchains can run code today)

## Intake (first, before any generating)

Never start by generating files. Before generating anything, ask the user these questions in ONE message, with your recommendation marked for each, then wait for their answers or a "go" accepting your recommendations. Shortcut: if the user already described the topic in their first message, or replies only "go" (or similar) at any point, treat every recommendation as accepted, state assumptions in one line, and generate in the next message. Skip the plan-approval wait unless this is a new language, an exam, or more than 3 lessons; for those, show the plan and wait.

Catalog context: when the paste comes from Stepwise's build page with a track selected, it ends with a 'MY STEPWISE CATALOG' block (selected track's modules, concepts with ids and prerequisites, lessons in teaching order, plus counts of other tracks). Treat it as ground truth: reuse concept ids exactly, chain prerequisites to listed ids, never reuse a listed lesson id, and if the request repeats a listed lesson, say so and propose the next one. A coding agent with repo access reads the same truth from content/ directly.

1. What to build, in plain words: a new language, a new module on an existing track, extra lessons in an existing module (deep dive, exam, or mini-game: trace-race / reorder-race / bug-hunt). Include the exact topics/subtopics to cover, anything to exclude, and any preferred official docs the user already uses (a reference, book, or docs site to link lessons to; if none, you pick official pages). Do not make the learner choose mode letters.
2. Which track or new language: an existing track (dart/go/rust/python or an imported track id), or the name of a new language to start.
3. Learner level: complete beginner / knows another language / advanced — affects worked-example depth.
4. How much: number of lessons or modules and rough minutes each.
5. Toolchain install, whenever lessons will run code: toolchain install URL, exact install command(s), and verify command you found on the official site. Mandatory for a new language, where you always include a `<track>/README.md` with runner setup steps unless the user explicitly says not to. For an existing or imported track, ask only if its toolchain may not be installed yet or is not Dart, Go, Rust, or Python (Setup > Run code > Toolchains at /setup/run#toolchains already covers those four); skip it if the user says the toolchain is already installed.
6. Anything I must not assume?

Never ask the user to paste `track.json`, `module.json`, or any existing file. Name an existing track by its id string in the paste; the app derives the track and module updates.

Mark one recommendation per question (for example "Recommendation: extra lessons in python/01-basics, because ..."). One message, all six questions; do not drip-feed them across turns. Pick sensible defaults instead of interrogating the learner.

Then propose the concrete plan before generating: track, module(s), concepts with prerequisites, and the lesson list with titles (and, for exam or mini-game modes, the time limit and pass mark you recommend). Wait for approval of that plan. Only then generate, following the matching workflow below.

## Workflow — Mode A: new language track

1. Scope was settled at intake (Mode A) and in the approved plan. Author one lesson at a time inside a module.
2. If the module or track does not exist yet, draft `track.json` and `module.json` first. Concepts are declared in the module file only; a lesson never invents a concept id.
3. Draft the lesson JSON. Register every lesson id in its parent `module.json` lessons list, in order, or the checker never sees it.
4. With repo access, write the content files into `content/<track>/...` in a clone and run `bun run content:check`. Without repo access, output the stepwise-add paste (below) and simulate the checker checks yourself. Paste the checker output into your working notes verbatim.
5. On failure, repair the draft from that verbatim output. That is one repair round. Re-run the full checker after each repair, not only the failing lesson.
6. Maximum 3 repair rounds per lesson. A lesson still failing after 3 rounds is removed from `module.json` and reported with the round-by-round format in AUTHORING.md section 9. Never ship it broken.
7. `bun run check` must also stay at 0 errors. Authoring needs no app code changes; if you believe one is required, stop and report instead of editing app code.
8. Hand the user the finished stepwise-add paste (see Export checklist and Stepwise-add paste format below): one JSON object in one fenced json block. The user pastes the reply into Stepwise and the app writes the files into their local `./content` folder. Writing the content files directly into a clone is still fine when you have repo access.

If you have no repo access (plain web chat), follow the same steps but simulate the checker checks listed in the setup page prompt yourself, run code where the chat allows it, and return one stepwise-add JSON object in one fenced json block. The user pastes the reply into Stepwise, then runs `bun run content:check` in a clone when possible.

## Mode B: continue an existing track with new modules

1. Intake first (Mode B), then read the existing track: `track.json` (module order, profile, language version) and the last existing module for voice and concept style. New concepts must stay acyclic across the whole track, including concepts in earlier modules.
2. Number each new module folder with the next free number in that track, and draft its `module.json` first: concepts declared there only, prerequisites referencing existing concept ids.
3. Author one lesson at a time, registering every lesson id in its parent `module.json` lessons list, in order.
4. Name the existing track by its id string in the stepwise-add paste. The app appends each new module id to `track.json` `modules` and writes the updated `track.json`. With repo access, make the same edits directly in the clone.
5. In a repo clone, write the files under `content/<track>/...` (or import the paste there) and run `bun run content:check`; repair from the verbatim output (max 3 rounds per lesson, then omit and report, as in Mode A). `bun run check` stays at 0 errors.

## Mode C: deep-dive / custom lesson into an existing track

Full rules: AUTHORING.md section 11. In short:

1. Intake first (Mode C), then pick the target from existing content: one track, one module, one existing concept. Read that concept's lessons so the new lesson goes deeper on one subtopic instead of repeating them.
2. The lesson keeps the target concept id and uses prerequisites `[that concept]` (an earlier lesson already teaches it). To teach a genuinely new subtopic area instead, append a new concept to `module.json` with prerequisites chained to existing concepts, and give its first lesson that concept's prerequisites. Never invent a concept id inside a lesson.
3. Number the new lesson file at max existing lesson number in the module plus one (two digits, kebab-case, id matches file name).
4. Send a stepwise-add paste naming the track id string and only the changed module fields: the new concept (when a genuinely new subtopic area opens) and the new or changed full lesson objects. The app merges by id, inserts the new lesson after the last lesson of its concept, and writes the updated `module.json`. Never reuse a lesson id from another module.
5. Run `bun run content:check` on the whole tree in a repo clone before handing over the paste.

## Mode D: exam lesson

Full rules: AUTHORING.md section 12. An exam lesson is a Mode C lesson (or a lesson of a new module) with the additive `exam` field: `timeLimitMinutes` (1 to 180) and `passPercent` (1 to 100). Requirements:

- At least 3 graded steps (aim for 5 or more): `predict`, `quiz`, `fill`, `edit`, `parsons`, `order`, `match`, `trace`, `spotbug`, `recall`, `labelDiagram`, `diagramSpotbug`, `stageOrder`.
- Every normal rule still applies unchanged: the sequence rule, step shapes, and compile-and-run verification. Exam lessons get no checker exemption.
- Scoring is first-attempt based with feedback deferred until submission (see AUTHORING.md section 12 for the player semantics). Design steps so the first submitted answer is a meaningful measure; do not rely on retry-until-correct.
- Register the lesson exactly like Mode C, as a stepwise-add merge into the existing module.

## Mode E: mini-game lesson

Mini-games are exam lessons (Mode D) built to a template; there is no extra schema. Templates live in AUTHORING.md section 12: trace-race (exam plus a `trace`/`predict` chain), reorder-race (exam plus a `parsons` chain), and bug-hunt (exam plus a `spotbug` chain). Intake settles which template, the time limit, and the pass mark; the approved plan names them before generating. Registration duties are Mode D's.

## File layout

Every track written into a clone follows this layout. Ids are lowercase kebab case (`[a-z0-9-]`, starting with a letter or digit) and must match folder and file names.

```text
content/
  <track-id>/
    track.json
    modules/
      <module-id>/
        module.json
        lessons/
          <lesson-id>.json
```

Example for Go: `content/go/track.json`, `content/go/modules/01-basics/module.json`, `content/go/modules/01-basics/lessons/01-hello.json`.

## JSON shapes (summary)

Full field rules are in AUTHORING.md and `src/lib/content/schema.ts`. The summary:

`track.json`: `schema` (1), `id`, `title`, `languageVersion` (measured string), `profile` (lowercase kebab, usually `<lang>-run`, for example `go-run` or `python-run`), `modules` (ordered module ids).

`module.json`: `schema` (1), `id`, `title`, `outcome` (one sentence), `concepts` (array of `{id, title, prerequisites}`), `lessons` (ordered lesson ids). Concepts stay acyclic across the whole track.

`lesson.json`: `schema` (1), `id` (matches file name), `title`, `concept` (exactly one concept id from the parent module), `prerequisites`, `minutes` (integer 3 to 15), `steps` (6 to 14), `sources` (2 to 4 official doc URLs matching the lesson's concepts: reference or book chapters and specific pages, not bare homepages unless that page is the doc itself; every URL must be one you are confident exists, or it stays out of the lesson and is marked UNCONFIRMED in the plan message; teach from them and paraphrase, never copy prose). Exam lessons add `exam` with `timeLimitMinutes` (1 to 180) and `passPercent` (1 to 100); see Mode D.

Sources and docs for stuck learners: agents with repo access write the `sources` field on every lesson (2 to 4 official URLs as above). When a `whyChosen`, `whyOthers`, blank `why`, parsons/order `explanation`, match `why`, or spotbug `explanation` explains an error or a language rule, end that field with a source link to the matching official page, formatted `[Rust Book: Slices](https://doc.rust-lang.org/book/ch04-03-slices.html)` (the doc's own short name for other languages), and include that page in `sources`. For an edit step that commonly trips learners (return type, signature, borrow, or a compiler-enforced rule), name the doc page to read when stuck by title in the step's `say` text, because `say` cannot contain links; the lesson's `sources` line carries the clickable links in the player.

Step fields per type are fixed by the schema. The eighteen types: `say`, `showCode`, `predict`, `run`, `fill`, `quiz`, `edit`, `diagram`, `labelDiagram`, `diagramSpotbug`, `stageOrder`, `recap`, `parsons`, `order`, `match`, `trace`, `spotbug`, `recall`. Every step carries `say`. Unknown fields are stripped silently, so a field the checker never reads proves nothing. Per-type required fields and rules are in AUTHORING.md section 4. `labelDiagram` reuses the diagram visual rules; node labels are the answers and must be unique, distractors unique and disjoint, and every placement must be taught earlier in the same lesson. `diagramSpotbug` flips it: the diagram is shown labelled, exactly one node or arrow is the flaw, and whyOthers holds one entry. `stageOrder` asks learners to tap the boxes in sequence (badges number the taps). Diagram kinds for the `diagram`, `labelDiagram`, `diagramSpotbug`, and `stageOrder` visuals: `boxes` (plain grid), `flow` (left-to-right dependency columns), `stack` (vertical), `timeline` (one row), `tree` (hierarchy built from edges), `grid` (fixed-column cells; optional `cols` 1..node count, default ceil(sqrt(n))), `callstack` (first authored node at the bottom), `sequence` (actors along the top, lifelines, messages in edge order), `states` (grid with curved arrows, cycles allowed), `memory` (stack column beside a heap grid; every node there needs `region` 'stack' or 'heap'). Edges may carry `dashed: true` for returns/replies. Full diagram rules in AUTHORING.md section 5.

Lesson type vocabulary: say, showCode, predict, quiz, fill, edit, run, diagram, labelDiagram, diagramSpotbug, stageOrder, parsons, order, match, trace, spotbug, recall, recap. When the learner asks for more of a type (for example "use parsons more often" or "add a diagram"), increase that type, keep the sequence rules, and note that the reference page with live examples is /lesson-types on a locally served copy. Sensible defaults: every lesson uses at least a say step plus a worked example (showCode, or diagram where structure carries the idea), and predict comes before writing (fill, edit, or run). Place a parsons step before an edit step when the learner will write the same or a similar function. Use trace before writing for stateful concepts. Use spotbug only after comprehension, with the explanation naming why the line is wrong. Put recall before recap for the core rule in most lessons. Use diagrams for structure and flow concepts, and match or order for terminology and process steps.

## Stepwise-add paste format (primary)

One paste adds to an existing track or creates a new language track. Paste the AI reply (raw JSON, a fenced json block, or prose around one JSON object) into the Stepwise paste box; the app extracts the JSON, validates it, shows a summary, and writes the files on confirm. Agents with repo access may still write the content files directly into a clone (see File layout below); both paths land the same files. Never ask the user to paste an existing `track.json` or `module.json`: the app already knows the tracks and derives the track and module updates.

Existing track (schematic; lessons are full lesson objects):

```json
{
  "kind": "stepwise-add",
  "schema": 1,
  "track": "python",
  "modules": [
    { "id": "05-functions", "title": "Functions", "outcome": "...", "concepts": [{ "id": "functions", "title": "Defining functions", "prerequisites": [] }], "lessons": ["<full lesson objects>"] }
  ]
}
```

New language track: `track` is an object instead of a string. The app derives `track.json` (schema 1, modules in paste order) and writes `readme` to `<track>/README.md` when present.

```json
"track": { "id": "zig", "title": "Zig", "languageVersion": "0.14.0", "profile": "zig-run", "readme": "Install notes: official install URL, install commands, verify command and output, then runner setup steps for adding zig-run." }
```

Rules:

- `kind` is exactly `stepwise-add`, `schema` is the number 1, `track` is an existing track id string or a new-track object, and `modules` is a non-empty array. Module objects in the paste carry no `schema` field; the app writes schema 1.
- New module: `title`, `outcome`, and `concepts` are required. Every lesson concept must be in the module concepts. The app appends the new module id to the track `modules` list and writes the updated `track.json`.
- Existing module (merge/upsert): send only what changes. Omitted `title`/`outcome` keep current values; provided concepts replace same-id concepts in place or append, unmentioned concepts stay; only new or changed lessons are sent as full objects, each lesson concept must exist in the merged concepts, a new lesson inserts after the last lesson of its concept, and re-sending a lesson id replaces it in place. A lesson id that belongs to another module in the track is an error. No `track.json` rewrite unless a new module was added.
- New track object: `id` is kebab-case and must not already exist (use the track id string to add to an existing track); `title`, `languageVersion`, and `profile` are required. `readme` is required for a new language track (an optional string of at most 200 KB in the importer); include the toolchain install steps and runner setup steps. Do not include a `modules` field in the track object; the app rejects it and derives the list from the paste modules. Duplicate concept ids in one module are rejected.
- Ids are lowercase kebab-case, no duplicate module ids in one paste, no duplicate lesson ids in one module, and every module needs at least one lesson. Limits: at most 1000 written files, each file at most 1 MB.
- Ways in: paste the reply into the Stepwise paste box (primary); write the files directly in a clone and run `bun run content:check`; or run `bun run content:import <reply.json>` in a clone (it accepts a stepwise-add reply file; legacy packs still work).
- Legacy shapes still accepted by the resolver: a `stepwise-pack` file, one lesson JSON, and one module JSON (including an optional top-level `"track": "<track id>"` hint, which is stripped from the written `module.json`). Validation lives in `src/lib/content/pack.ts` (`resolveImport`, `extractJsonObject`, `parsePack`, `expandPack`, `isPackJson`, `parseSingleLessonPaste`, `parseSingleModulePaste`).
- Too long for one reply: emit one complete stepwise-add per module. For a new track the first reply carries the track object; later replies use the new track id string. Each reply is independently importable.

## Sequence and say rules (checker-enforced)

Every lesson, in order:

1. At least one `showCode` or `diagram` step before any `predict`, `quiz`, `labelDiagram`, `diagramSpotbug`, or `stageOrder`.
2. At least one `predict` or `quiz` step after the first teach step and before the first `run` step.
3. At least one `fill` or `edit` step.
4. `recap` as the last step.

Every `say`: aim for at most 60 visible words, one idea, plain words. That word count is guidance only: the checker sets no word-count limit, the schema allows up to 4000 characters as a sanity bound only, and the checker enforces that 4000-character bound plus the rich-text safety rules (no unmatched backticks or `**`, no link syntax, headings, raw HTML tags, or more than 4 bullets). Aim to keep every lesson file under 100 KB.

The first step is the opener, the one `say` exempt from the 60-word aim (full rule in AUTHORING.md and the build prompt OPENER RULE). Four beats in order: hook (a concrete thing the learner cannot do yet), payoff ("By the end of this lesson you will be able to ...", observable, from the recap and edit task), bridge (what the prerequisites taught plus the one new twist; a track's first lesson says it starts from zero), then a short roadmap of learner actions plus at most 2 to 3 new terms defined in plain words, no syntax. Aim for 90 to 140 words under 8 minutes and 130 to 200 words at 8 minutes or more, hard cap 250. No solution code and no construct teaching on the opener; exam openers state what is tested without revealing answers; probe openers never teach (hook, goal, bridge only). Opener words count in the minutes estimate, so set `minutes` after writing it.


Beginner coverage rules (checker WARN, R1-R8; fix every warning before shipping):

- Construct-coverage: the plan message lists new constructs plus the teaching lesson per construct; graded code (predict/quiz/fill/trace/edit/run, incl. starter and choices) may only use constructs taught earlier in the lesson or prerequisites.
- Gloss magic tokens (:=, defer, pub, ->, ::, unwrap(, ?., ??, =>, def, None) at first use in the track in at most 10 plain words; never debut one in an edit starter.
- Every whyChosen ends with a matching source link in sources; whyOthers, blank why, and explanation link when stating a rule.
- Sources are unique pages (anchors/trailing slashes do not make a new page) with at least one symbol-anchored reference; no bare pkg.go.dev/dart.dev roots, no go.dev tutorial roots beyond module 0.
- Minutes formula: est = round(learnerWords/45 + displayCodeLines/6 + editSolutionLines/4); declared minutes within 40% of est (learnerWords = say/task/why/explanation/choices words; displayCodeLines = showCode/run/predict code lines + edit starter lines; editSolutionLines = solution or sum of solutionFiles lines).
- Fill why names each wrong choice failure mode in separate clauses (aim at least 6 words per choice).
- Edit function must have shown output earlier; solution introduces at most one unseen construct; name shape changes in edit say (closure->method, Lock->defer, value->pointer); edit tests include a case not stated earlier.
- Diagram budget: max 1 before first code step, max 2 per lesson; diagrams do not count as construct teaching.
- Recap restates only shown facts; no absolutes (always/never/every/only) without a shown exception.

Prerequisites: for the first lesson of a concept use that concept's prerequisites from `module.json`; for a later lesson in a concept an earlier lesson already teaches, use `[concept]`. Empty only for the first lesson of a track. Never require the concept this same lesson first teaches.

Choices: 2 to 4, unique. `answerIndex` in range. `whyOthers` has exactly one line per wrong choice. `predict` runs its code, so the correct choice must equal the actual trimmed stdout. `showCode` should always set `expectedOutput`, or the checker skips the verification run. `fill` code uses `{{blankId}}` markers matching `blanks` ids (1 to 4 blanks, no `lang` field on fill). Never put a fill marker inside a Python f-string: the checker substitutes the marker text into the code and doubled braces in an f-string are literal braces, so the program prints the choice word instead of its value. Build the blanked part with concatenation or a plain string, then mentally run the substituted program. `edit` needs a `solution` that passes its tests and a `starter` that fails them; a starter that already passes fails validation. An edit step whose code has no entrypoint of its own, in any language (a Rust `pub fn` with no `fn main`, a Go helper with no `func main`, Python defs with no `__main__` guard, Dart helpers with no `void main`), MUST carry `demo: { main, inputs? }`: `main` (1 to 16000 characters) is a full entrypoint snippet that reads one stdin line per `inputs` entry (at most 6, each `{id, label, default?}`) in declared order, calls the lesson code, and prints the result; the checker runs it against the solution on the input defaults and fails unless it exits cleanly. Omit `demo` when the starter already has a main; the checker fails both mistakes. Rust demo mains are `src/main.rs` contents using the lib crate (`use stepwise_tmp::...`); Go demo mains are an extra `package main` file with `func main` (written as `demo_main.go`); Python demo mains append under a `__main__` guard; Dart demo mains define `void main()`. See AUTHORING.md sections 4 to 7 for diagram, edit, `normalize`, and `acceptOutputs` rules.

## Toolchain profiles and compile constraints

Code steps run only through a runner profile: `dart-run`/`dart-test`, `go-run`/`go-test`, `rust-run`/`rust-test`, or `python-run`/`python-test` today (see `src/lib/runner/profiles.ts`). The checker compiles and runs every code-bearing step, every edit solution, and every edit starter for tracks with a known profile.

**Warning-free success samples (checker-enforced).** Shipped sample code must compile and run without warnings on stderr: `showCode` and `run` code, `fill` code with correct choices substituted, `parsons` assembled programs, `trace` code, `spotbug` `fixedCode`, predict code, `edit` starter and solution code presented as runnable, and `demo.main` must produce no stderr warnings. Leave no unused assignments, imports, or variables, and read every binding before reassigning it or letting it go out of scope (print a mutable variable's first value before reassigning it, or declare the binding and assign after). The checker fails a success-path run that leaves warnings on stderr, naming the lesson, step, and first stderr line. An `edit` starter is not a success sample, but it must still compile cleanly with no warnings and fail its tests by assertion (a wrong return value or wrong output), never by a syntax or compile error. Ship it as a compiling placeholder with the correct signature (for example, a body returning `0`, `None`, or an empty value); the checker enforces this starter compile gate in all languages, in legacy and files mode. A `spotbug` buggy program is the exception: it is the exercise, not a success sample, so a warning-causing pattern may appear there only as the bug being taught.

**Focus goals, fading, and step bridges (authoring rules; the goal rule is checker-enforced).** Every `showCode` focus entry requires `goal`: a 2 to 6 word verb phrase naming that range's subgoal, and the checker fails any focus entry with no goal. Fade support by module position: complete worked examples in early modules; in later modules show skeleton or completion-first examples (signature and setup shown, body completed in fill or edit). Parsons bridge: place a parsons step assembling a function before an edit step that writes the same or a similar function, and include a distractor line. Put recall before recap for the core rule in most lessons; put trace before fill or edit for stateful concepts (after showCode); place spotbug only after predict or trace comprehension, with its explanation naming the bug cause.

New language path, stated plainly:

- A stepwise-add paste for any new track id imports into Stepwise today. Import accepts any lowercase kebab track id with the same folder layout.
- Code-running steps need two things: the language toolchain installed on the user's machine, and a runner profile for that toolchain in `src/lib/runner/profiles.ts`. That profile is app code, not part of the JSON paste, so never claim a brand-new language runs code with zero code changes.
- Until that profile exists, the checker skips compile-run checks for the track with a no-runner reason (skips do not fail the check), and in the app code-executing steps report "No runner for this language yet" while reading, say, showCode, predict, quiz, fill, diagram, labelDiagram, diagramSpotbug, stageOrder, parsons, order, match, trace, spotbug, recall, and recap steps still display.
- Write `profile` as the intended name (for example `kotlin-run`) and write all lessons normally.
- Always include `readme` in the new-track object, written to `<track>/README.md` at the track root. The import writes it to disk and Stepwise shows it on the track page under Install and runner setup (never in the lesson player); it exists for the user's per-language install and runner setup notes. It must contain:
  1. Toolchain install: the official install URL, exact install command(s), the verify command, and what its output looks like. Mark anything you are not sure of UNCONFIRMED.
  2. Runner setup in Stepwise: concrete steps for a clone:
     - in `src/lib/runner/profiles.ts` add `<profile>` (and `<lang>-test` if needed) to the `ProfileName` union, `INSTALL_URLS`, `BINARIES`, `TIMEOUTS`, `KNOWN_PROFILES`, and `RUNNER_LANGUAGES`;
     - add an explicit `runProfileInner` branch with the language's compile and run commands (never rely on the existing final else branch, which is Dart), plus a `profileForTest` mapping from `<profile>` to `<lang>-test` when edit tests are supported;
     - in `src/lib/runner/clientRun.ts` add `runProfileForLang` and `testProfileFor` mappings from the step lang to `<profile>` and `<lang>-test`;
     - add the profile names to the `PROFILES` list in `companion/index.ts`, rebuild with `bun run companion:bundle`, run `bun run check`, and verify one run step and one edit step in the app. If you are a coding agent with repo access, you may make these app changes yourself.
  3. One sentence stating that until the runner profile exists, code-executing steps show "No runner for this language yet", while reading, say, showCode, predict, quiz, fill, diagram, labelDiagram, diagramSpotbug, stageOrder, parsons, order, match, trace, spotbug, recall, and recap steps still display.
  Keep the readme at most 200 KB.
- In the final reply, after the USER CHECKLIST, add a RUNNER SETUP section for a new language track. Repeat the exact toolchain install and runner profile steps as a short numbered list, then one line saying the track imports now and its code steps stay unverified until the runner profile is added. Existing Dart, Go, Rust, and Python tracks do not need that section, but a profile existing in the app does not mean the toolchain is installed on the learner's machine: unless the user said it is already installed, name the toolchain in the plan and add its official install URL and verify command as the last numbered item of the USER CHECKLIST (for Dart, Go, Rust, and Python, pointing to Stepwise Setup > Run code > Toolchains at /setup/run#toolchains is enough). Stepwise displays the track readme on the track page under Install and runner setup, but never in the lesson player, so install guidance the learner must see before starting also belongs in the plan and final reply, not only in the readme.

## Roadmap note: full new languages

A full new language is Mode A: a new-track stepwise-add paste (a new track folder under `content/<track>/...` when written into a clone) plus the runner-profile requirement already stated in Toolchain profiles above (the paste imports today; code steps need a profile in the app before they run). This section only cross-references that requirement; it does not change it.

## Export checklist

- Either one stepwise-add paste per the Stepwise-add paste format above (paste the reply into Stepwise), or folder is `content/<track>/...` exactly as in File layout (written directly in a clone), or a legacy stepwise-pack file (dashboard pick or `bun run content:import`), or a zip/folder whose contents the dashboard import accepts: paths normalized by stripping an optional leading `content/`, then `<track>/track.json`, optional `<track>/README.md`, `<track>/modules/<module>/module.json`, `<track>/modules/<module>/lessons/<lesson>.json`.
- Every id matches its folder or file name. Every listed lesson file exists. Every concept id a lesson uses exists in its module.
- `bun run content:check` passes in a repo clone (skips allowed only for a track with no runner profile yet, and named in the report).
- Warning-free self-check: every success sample traces clean on stderr (no unused assignments, imports, or variables; every binding read before reassignment or scope end), with the spotbug buggy program as the only exception. Every `edit` starter also compiles warning-free with the correct signature and fails its tests by assertion (a compiling placeholder returning a wrong value), never by a syntax or compile error; the checker enforces this starter compile gate in all languages and both edit representations.
- Focus goal check: every `showCode` focus entry has a `goal` subgoal label (2 to 6 word verb phrase naming that range's subgoal); the checker fails any missing goal.
- Fading by module position: complete worked examples in early modules; skeleton or completion-first examples in later modules (signature and setup shown, body completed in fill or edit).
- Parsons bridge: a parsons step assembling a function before an edit step that writes the same or a similar function, with a distractor line.
- Recall before recap for the core rule in most lessons; trace before fill or edit for stateful concepts, and spotbug only after predict or trace comprehension.
- No copied prose from official docs; lessons link to the docs in `sources` instead. Every lesson carries 2 to 4 official sources, and why or explanation fields that explain an error or rule end with the matching source link.
- Report includes the checker PASS output pasted verbatim, plus lessons omitted after 3 repair rounds, if any.

## Done criteria

The work is done when `bun run content:check` prints PASS (for example `content:check PASS (skips: 0, failures: 0)` for Dart, Go, Rust, and Python tracks) and that output is pasted in your report. For a new-language track, done means PASS with named no-runner skips, and the report states plainly that code steps are unverified until a runner profile is added.
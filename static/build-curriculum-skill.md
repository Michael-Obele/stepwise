<!-- Source of truth: skills/build-curriculum/SKILL.md in the repo. Keep this copy in sync. -->
---
name: build-stepwise-curriculum
description: Use when the user wants to add a language track or new modules and lessons to Stepwise, the local-first Dart, Go, and Rust learning app, or to generate a curriculum pack for any new language track that imports into Stepwise on the user's own machine — new tracks, continued tracks, deep-dive lessons, exam lessons, and mini-game lessons, always starting with a batched intake of questions before generating anything.
---

# Build a Stepwise curriculum pack

Stepwise is a local-first learning app: short lessons teach Dart, Go, and Rust by running code on the learner's own machine.
A curriculum pack is plain JSON files under a content folder. No app code changes are needed to add lessons to an existing track, or a whole new track.
Nothing is uploaded to a Stepwise server: the pack imports into the local app on the user's machine.

## Where the contract lives

Read these first, in this order. If you can browse or clone, use the repo. If not, the prompt on the setup page carries the same contract in full.

1. Authoring guide: `content/AUTHORING.md` in the repo, or https://github.com/Michael-Obele/stepwise/blob/main/content/AUTHORING.md
2. Schema (source of truth for every field): `src/lib/content/schema.ts`, or https://github.com/Michael-Obele/stepwise/blob/main/src/lib/content/schema.ts
3. One existing track for shape and voice: `content/go/modules/01-basics/module.json` and one lesson beside it under `content/go/modules/01-basics/lessons/`
4. Runner profiles: `src/lib/runner/profiles.ts` (which toolchains can run code today)

## Intake (first, before any generating)

Never start by generating files. Before generating anything, ask the user these questions in ONE message, with your recommendation marked for each, then wait for their answers or a "go" accepting your recommendations:

1. Mode: (A) new language track, (B) continue an existing track with new modules, (C) deep-dive lesson(s) inside an existing module, (D) exam lesson, (E) mini-game lesson (trace-race / reorder-race / bug-hunt).
2. Language (for C/D/E name the existing track: dart/go/rust or an imported one).
3. Scope: exact topics/subtopics to cover, anything to exclude, and any preferred official docs the user already uses (a reference, book, or docs site to link lessons to; if none, you pick official pages).
4. Learner level: complete beginner / knows another language / advanced — affects worked-example depth.
5. How much: number of lessons or modules and rough minutes each.
6. For a new language only: toolchain install URL + verify command you found on the official site, and confirm a <track>/README.md with install notes is wanted.
7. Anything I must not assume?

Mark one recommendation per question (for example "Recommendation: (C), because ..."). One message, all seven questions; do not drip-feed them across turns.

Then propose the concrete plan before generating: track, module(s), concepts with prerequisites, and the lesson list with titles (and, for exam or mini-game modes, the time limit and pass mark you recommend). Wait for approval of that plan. Only then generate files, following the Mode A workflow below or the matching mode section.

## Workflow — Mode A: new language track

1. Scope was settled at intake (Mode A) and in the approved plan. Author one lesson at a time inside a module.
2. If the module or track does not exist yet, draft `track.json` and `module.json` first. Concepts are declared in the module file only; a lesson never invents a concept id.
3. Draft the lesson JSON. Register every lesson id in its parent `module.json` lessons list, in order, or the checker never sees it.
4. In a clone of the repo, copy the pack into `content/<track>/...` and run `bun run content:check`. Paste the output into your working notes verbatim.
5. On failure, repair the draft from that verbatim output. That is one repair round. Re-run the full checker after each repair, not only the failing lesson.
6. Maximum 3 repair rounds per lesson. A lesson still failing after 3 rounds is removed from `module.json` and reported with the round-by-round format in AUTHORING.md section 9. Never ship it broken.
7. `bun run check` must also stay at 0 errors. Authoring needs no app code changes; if you believe one is required, stop and report instead of editing app code.
8. Hand the user the finished pack file (see Export checklist and Single-file pack format below). The user imports that single file on the Stepwise dashboard, or expands it in a clone with `bun run content:import <pack.json>`; the expanded files land in their local `./content` folder and the local app serves them. Writing the content files directly into a clone is still fine when you have repo access.

If you have no repo access (plain web chat), follow the same steps but simulate the checker checks listed in the setup page prompt yourself, run code where the chat allows it, and return one pack file with full JSON contents (`FILE: stepwise-pack.json`). The user expands it with the dashboard import or `bun run content:import`, then runs `bun run content:check`.

## Mode B: continue an existing track with new modules

1. Intake first (Mode B), then read the existing track: `track.json` (module order, profile, language version) and the last existing module for voice and concept style. New concepts must stay acyclic across the whole track, including concepts in earlier modules.
2. Number each new module folder with the next free number in that track, and draft its `module.json` first: concepts declared there only, prerequisites referencing existing concept ids.
3. Author one lesson at a time, registering every lesson id in its parent `module.json` lessons list, in order.
4. Add each new module id to `track.json` `modules` in teaching position. The pack must include the updated `track.json`, the new module folders, and every lesson file.
5. Copy the pack into a repo clone under `content/<track>/...` and run `bun run content:check`; repair from the verbatim output (max 3 rounds per lesson, then omit and report, as in Mode A). `bun run check` stays at 0 errors.

## Mode C: deep-dive / custom lesson into an existing track

Full rules: AUTHORING.md section 11. In short:

1. Intake first (Mode C), then pick the target from existing content: one track, one module, one existing concept. Read that concept's lessons so the new lesson goes deeper on one subtopic instead of repeating them.
2. The lesson keeps the target concept id and uses prerequisites `[that concept]` (an earlier lesson already teaches it). To teach a genuinely new subtopic area instead, append a new concept to `module.json` with prerequisites chained to existing concepts, and give its first lesson that concept's prerequisites. Never invent a concept id inside a lesson.
3. Number the new lesson file at max existing lesson number in the module plus one (two digits, kebab-case, id matches file name).
4. Register the lesson id in the module's `lessons` list directly after that concept's lessons (at the end when the concept is the module's last), and include the updated `module.json` in the pack. Without it the import never registers the lesson.
5. Run `bun run content:check` on the whole tree in a repo clone before handing over the pack.

## Mode D: exam lesson

Full rules: AUTHORING.md section 12. An exam lesson is a Mode C lesson (or a lesson of a new module) with the additive `exam` field: `timeLimitMinutes` (1 to 180) and `passPercent` (1 to 100). Requirements:

- At least 3 graded steps (aim for 5 or more): `predict`, `quiz`, `fill`, `edit`, `parsons`, `order`, `match`, `trace`, `spotbug`, `recall`.
- Every normal rule still applies unchanged: the sequence rule, step shapes, and compile-and-run verification. Exam lessons get no checker exemption.
- Scoring is first-attempt based with feedback deferred until submission (see AUTHORING.md section 12 for the player semantics). Design steps so the first submitted answer is a meaningful measure; do not rely on retry-until-correct.
- Register the lesson exactly like Mode C, including the updated `module.json` in the pack.

## Mode E: mini-game lesson

Mini-games are exam lessons (Mode D) built to a template; there is no extra schema. Templates live in AUTHORING.md section 12: trace-race (exam plus a `trace`/`predict` chain), reorder-race (exam plus a `parsons` chain), and bug-hunt (exam plus a `spotbug` chain). Intake settles which template, the time limit, and the pass mark; the approved plan names them before generating. Registration duties are Mode D's.

## File layout

Every pack follows this layout. Ids are lowercase kebab case (`[a-z0-9-]`, starting with a letter or digit) and must match folder and file names.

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

Step fields per type are fixed by the schema. The fifteen types: `say`, `showCode`, `predict`, `run`, `fill`, `quiz`, `edit`, `diagram`, `recap`, `parsons`, `order`, `match`, `trace`, `spotbug`, `recall`. Every step carries `say`. Unknown fields are stripped silently, so a field the checker never reads proves nothing. Per-type required fields and rules are in AUTHORING.md section 4.

Lesson type vocabulary: say, showCode, predict, quiz, fill, edit, run, diagram, parsons, order, match, trace, spotbug, recall, recap. When the learner asks for more of a type (for example "use parsons more often" or "add a diagram"), increase that type, keep the sequence rules, and note that the reference page with live examples is /lesson-types on a locally served copy. Sensible defaults: every lesson uses at least a say step plus a worked example (showCode, or diagram where structure carries the idea), and predict comes before writing (fill, edit, or run). Place a parsons step before an edit step when the learner will write the same or a similar function. Use trace before writing for stateful concepts. Use spotbug only after comprehension, with the explanation naming why the line is wrong. Put recall before recap for the core rule in most lessons. Use diagrams for structure and flow concepts, and match or order for terminology and process steps.

## Single-file pack format

One pack file carries a whole import. Agents with repo access may still write the content files directly (see File layout below); emitting a pack is the other path, and both land the same files. Share it with a user who has no clone through the dashboard; expand it in a clone with the CLI.

Pack JSON, schema 1:

```json
{
  "kind": "stepwise-pack",
  "schema": 1,
  "track": { "schema": 1, "id": "python", "title": "Python", "languageVersion": "Python 3.12.3", "profile": "python-run", "modules": ["01-basics", "02-looping"] },
  "trackReadme": "optional markdown, written to <track>/README.md",
  "modules": [
    { "schema": 1, "id": "02-looping", "title": "Looping", "outcome": "...", "concepts": [{ "id": "for-loop", "title": "For loops", "prerequisites": ["hello"] }], "lessons": ["<full lesson objects>"] }
  ]
}
```

Rules:

- `track` is always the FULL current `track.json` object. Its `modules` list holds ALL module ids in teaching order (existing and new). For an existing track, start from the pasted `track.json` and append or insert the new ids.
- `modules` holds ONLY the modules being written in this import (new or changed), each with the full module fields that will be written (`schema`, `id`, `title`, `outcome`, `concepts`) and `lessons` as full lesson OBJECTS. Every pack module id must appear in `track.modules`.
- `lessonIds` (existing module, partial update only): when present, expansion writes `module.json` `lessons` from `lessonIds` instead of from the lesson objects. A deep-dive pack therefore carries `lessonIds` = the full existing list from the pasted `module.json` with each new id inserted in position, and `lessons` = ONLY the new or changed lesson objects. `lessonIds` must list every lesson object id, with no duplicates. Omit `lessonIds` for a new module; expansion then derives the list from the lesson objects.
- `trackReadme` is optional, one markdown string of at most 200 KB, written to `<track>/README.md` (the new-language install notes go here). Omit it when the track needs no README.
- Expansion writes only: `<track>/track.json`, `<track>/README.md` (when `trackReadme` is present), and per pack module `modules/<id>/module.json` plus `modules/<id>/lessons/<lesson>.json` per lesson object. Nothing else on disk is touched.
- Limits: at most 1000 expanded files, each at most 1 MB. Validation lives in `src/lib/content/pack.ts` (`parsePack`, `expandPack`, `isPackJson`): kind and schema, the track and module and lesson schemas, kebab ids, unique module and lesson ids, pack modules listed in `track.modules`, and `lessonIds` covering every lesson object.
- Ways in: pick the single pack file in the dashboard import section (the companion writes the expanded files), or in a clone run `bun run content:import <pack.json> [contentRoot]` (content root defaults to `./content`).
- One-paste shapes: the dashboard paste box also accepts one lesson JSON to add or update a single lesson (the app derives module placement from the lesson concept in the picked track, or from a Module picker pin to a module that itself teaches the lesson concept, and refuses a new lesson whose concept no module in that track teaches), and one new-module JSON with full lesson objects as its `lessons` (the app derives the `track.json` registration; pick the track and the `Add new module` pin). The full stepwise-pack JSON above is unchanged.
- External-AI prompt: on request the build-stepwise-pack prompt outputs only these minimal shapes (one lesson object, or one module object with full lesson objects), with no pack envelope to assemble.
- Too long for one pack: emit one complete pack per module (`pack-1.json`, `pack-2.json`, ...). Each part is independently importable, carries the same consistent full `track` object, and import order does not matter.

Full detail: AUTHORING.md section 14.

## Sequence and say rules (checker-enforced)

Every lesson, in order:

1. At least one `showCode` or `diagram` step before any `predict` or `quiz`.
2. At least one `predict` or `quiz` step after the first teach step and before the first `run` step.
3. At least one `fill` or `edit` step.
4. `recap` as the last step.

Every `say`: aim for at most 60 visible words, one idea, plain words. That word count is guidance only: the checker sets no word-count limit, the schema allows up to 4000 characters as a sanity bound only, and the checker enforces that 4000-character bound plus the rich-text safety rules (no unmatched backticks or `**`, no link syntax, headings, raw HTML tags, or more than 4 bullets). Aim to keep every lesson file under 100 KB.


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

Choices: 2 to 4, unique. `answerIndex` in range. `whyOthers` has exactly one line per wrong choice. `predict` runs its code, so the correct choice must equal the actual trimmed stdout. `showCode` should always set `expectedOutput`, or the checker skips the verification run. `fill` code uses `{{blankId}}` markers matching `blanks` ids (1 to 4 blanks, no `lang` field on fill). `edit` needs a `solution` that passes its tests and a `starter` that fails them; a starter that already passes fails validation. An edit step whose code has no entrypoint of its own, in any language (a Rust `pub fn` with no `fn main`, a Go helper with no `func main`, Python defs with no `__main__` guard, Dart helpers with no `void main`), MUST carry `demo: { main, inputs? }`: `main` (1 to 16000 characters) is a full entrypoint snippet that reads one stdin line per `inputs` entry (at most 6, each `{id, label, default?}`) in declared order, calls the lesson code, and prints the result; the checker runs it against the solution on the input defaults and fails unless it exits cleanly. Omit `demo` when the starter already has a main; the checker fails both mistakes. Rust demo mains are `src/main.rs` contents using the lib crate (`use stepwise_tmp::...`); Go demo mains are an extra `package main` file with `func main` (written as `demo_main.go`); Python demo mains append under a `__main__` guard; Dart demo mains define `void main()`. See AUTHORING.md sections 4 to 7 for diagram, edit, `normalize`, and `acceptOutputs` rules.

## Toolchain profiles and compile constraints

Code steps run only through a runner profile: `dart-run`/`dart-test`, `go-run`/`go-test`, or `rust-run`/`rust-test` today (see `src/lib/runner/profiles.ts`). The checker compiles and runs every code-bearing step, every edit solution, and every edit starter for tracks with a known profile.

**Warning-free success samples (checker-enforced).** Shipped sample code must compile and run without warnings on stderr: `showCode` and `run` code, `fill` code with correct choices substituted, `parsons` assembled programs, `trace` code, `spotbug` `fixedCode`, predict code, `edit` starter and solution code presented as runnable, and `demo.main` must produce no stderr warnings. Leave no unused assignments, imports, or variables, and read every binding before reassigning it or letting it go out of scope (print a mutable variable's first value before reassigning it, or declare the binding and assign after). The checker fails a success-path run that leaves warnings on stderr, naming the lesson, step, and first stderr line. An `edit` starter is not a success sample, but it must still compile cleanly with no warnings and fail its tests by assertion (a wrong return value or wrong output), never by a syntax or compile error. Ship it as a compiling placeholder with the correct signature (for example, a body returning `0`, `None`, or an empty value); the checker enforces this starter compile gate in all languages, in legacy and files mode. A `spotbug` buggy program is the exception: it is the exercise, not a success sample, so a warning-causing pattern may appear there only as the bug being taught.

**Focus goals, fading, and step bridges (authoring rules; the goal rule is checker-enforced).** Every `showCode` focus entry requires `goal`: a 2 to 6 word verb phrase naming that range's subgoal, and the checker fails any focus entry with no goal. Fade support by module position: complete worked examples in early modules; in later modules show skeleton or completion-first examples (signature and setup shown, body completed in fill or edit). Parsons bridge: place a parsons step assembling a function before an edit step that writes the same or a similar function, and include a distractor line. Put recall before recap for the core rule in most lessons; put trace before fill or edit for stateful concepts (after showCode); place spotbug only after predict or trace comprehension, with its explanation naming the bug cause.

New language path, stated plainly:

- A pack for any new track id (for example `python`) imports into Stepwise today. Import accepts any lowercase kebab track id with the same folder layout.
- Code-running steps need a runner profile for that toolchain in `src/lib/runner/profiles.ts`. That is a small code change for a maintainer or a coding agent working in the repo, not part of the pack.
- Until that profile exists, the checker skips compile-run checks for the track with a no-runner reason (skips do not fail the check), and in the app the reading, predict, fill, quiz, and diagram steps work while run and edit steps report no runner for this language yet.
- Never claim a brand-new language runs code with zero code changes. Write `profile` as the intended name (for example `python-run`) and say in your report that code steps stay unverified until the profile lands.
- A new-language pack MUST include `<track>/README.md` at the track root. The import writes it to disk and the app ignores it; it exists for your per-language install notes. It must contain: the official toolchain install URL, the verify command and what its output looks like, and one sentence stating the runner-profile status (code steps need a runner profile added in the app before they run). Existing Dart, Go, and Rust tracks do not need one, but may carry one.

## Roadmap note: full new languages

A full new language is Mode A: a new track folder under `content/<track>/...` plus the runner-profile requirement already stated in Toolchain profiles above (the pack imports today; code steps need a profile in the app before they run). This section only cross-references that requirement; it does not change it.

## Export checklist

- Either one pack file per Single-file pack format above (dashboard pick or `bun run content:import`), or folder is `content/<track>/...` exactly as in File layout, or a zip/folder whose contents the dashboard import accepts: paths normalized by stripping an optional leading `content/`, then `<track>/track.json`, optional `<track>/README.md`, `<track>/modules/<module>/module.json`, `<track>/modules/<module>/lessons/<lesson>.json`.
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

The pack is done when `bun run content:check` prints PASS (for example `content:check PASS (skips: 0, failures: 0)` for Dart, Go, and Rust tracks) and that output is pasted in your report. For a new-language track, done means PASS with named no-runner skips, and the report states plainly that code steps are unverified until a runner profile is added.
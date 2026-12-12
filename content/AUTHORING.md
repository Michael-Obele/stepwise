# Authoring lessons for Stepwise

Author one lesson at a time. A lesson is one JSON file. Never edit app code to make a lesson pass. Never start a dev server for authoring. The checker is the proof.

## 1. Read first, in this order

1. `content/<track>/track.json` — track id, `languageVersion`, profile name, module order.
2. The parent `module.json` — outcome sentence, concepts and their prerequisites, lesson order.
3. The previous lesson in the module (if any) — match its voice, step shape, and support level. Do not repeat its examples verbatim.
4. The official source pages listed in `sources` for the new lesson. Teach from these; paraphrase in your own words and link them. Never copy prose, examples, or exercise text from them. Official docs only: `go.dev/tour/...`, `pkg.go.dev/fmt`, `dart.dev/language/...`, `doc.rust-lang.org/book/chNN-...`.

If a needed concept id or prerequisite is missing from `module.json`, stop and fix the module file first (concepts stay acyclic track-wide). Do not invent concept ids inside a lesson.

## 2. Lesson file rules

| Field | Rule |
| --- | --- |
| `schema` | `1` |
| `id` | matches the file name without `.json`, folder `lessons/`, kebab-case |
| `title` | short learner-facing title |
| `concept` | exactly one concept id from the parent module |
| `prerequisites` | concept ids finished before this lesson unlocks it. For the first lesson of a concept, use that concept's prerequisites from `module.json`; for a later lesson in a concept an earlier lesson already teaches, use `[concept]`. Empty only for the first lesson of a track. Never require the concept this same lesson first teaches (that locks the lesson forever). |
| `minutes` | integer, 3 to 15 |
| `steps` | 6 to 14 steps |
| `sources` | official doc URLs only (see section 1), pages that really exist |

Every step carries `say`: at most 60 visible words, one idea, plain words. The checker counts visible words and fails over 60. File stays under 100 KB. Ids inside track/module/lesson files must match their folder/file names.

`say` may use the markdown-lite subset (capability slice 1): backtick spans for inline code, `**bold**` spans, and lines starting with `- ` as a bullet list (at most 4 bullets, one line each). Nothing else: no headings, links, tables, or raw HTML tags. The checker rejects unmatched backticks or `**`, `](` link syntax, a line starting with `#`, more than 4 bullets, and HTML tags; messages name the step. Word count strips backticks, `**`, and bullet dashes, so markup never inflates the count. Example: "The loop keeps only `for count < 3`, so the body must move `count`." Generic-type text such as `<String>` is plain text and stays legal; only real HTML tags are rejected.

## 3. Sequence rule (checker-enforced)

In order, every lesson must contain:

1. At least one teach step (`showCode` or `diagram`) before any predict-class step.
2. At least one predict-class step after the first teach step and before the first `run` step. Predict-class: `predict`, `quiz`, `match`, `order`.
3. At least one do-class step (`fill`, `edit`, or `parsons`).
4. `recap` as the last step.

Support fading across a module (authoring rule, not checker-enforced): early lessons lean on complete `showCode` plus `fill`; middle lessons add `edit` with a working-shaped starter; the module's final lesson states its edit task as a spec sentence with a starter that is only a skeleton. Never jump from full examples straight to a blank page inside one lesson.

## 4. Step types and fields

Only these twelve types exist: `say`, `showCode`, `predict`, `run`, `edit`, `fill`, `quiz`, `diagram`, `recap`, `parsons`, `order`, `match`. A step type not in `src/lib/content/schema.ts` is invalid. Unknown fields are silently stripped by the schema, so a field the checker never reads proves nothing.

| Type | Required fields beyond `type`/`say` | Checker behaviour |
| --- | --- | --- |
| `say` | none | word count only |
| `showCode` | `lang`, `code`, `focus` (array of `{lines:[from,to], note, goal?}`, 1-based lines; `goal` at most 80 chars names the purpose of the range) | Always set `expectedOutput`: the checker compiles and runs `code` and compares trimmed stdout. Without `expectedOutput` the checker skips the run, so an unverified example can slip in. The player shows `goal` as the heading above `note` when present. |
| `predict` | `lang`, `code`, `question`, `choices` (2-4, unique), `answerIndex`, `whyChosen`, `whyOthers` (exactly one line per wrong choice) | Runs `code`; `choices[answerIndex]` must equal the actual trimmed stdout. |
| `run` | `lang`, `code`, `expectedOutput`, `note` | Runs `code`; stdout must match `expectedOutput` under `normalize`. |
| `fill` | `code` with `{{blankId}}` markers, `expectedOutput`, `blanks` (1-4; each `id`, `choices` 2-4, `answerIndex`, `why`). No `lang` field on fill. | Substitutes each blank's chosen choice, then compiles, runs, and compares to `expectedOutput`. |
| `quiz` | `question`, `choices` (2-4, unique), `answerIndex`, `whyChosen`, `whyOthers` (one per wrong choice) | Shape only: unique choices, answer in range, `whyOthers` length. No code runs, so every quiz claim must be taught by an earlier step in the same lesson. |
| `edit` | `lang`, `starter`, `task` (one sentence), `solution`, `tests` (at least one `{name, files}`) | See section 6. `solution` must pass, `starter` must fail. |
| `diagram` | `caption`, `visual{kind, nodes, edges, start, highlights}`, optional `stageNotes` (one string per highlight advance, parallel to `highlights`), optional `animate` (boolean) | See section 5. |
| `recap` | `bullets` (3-5 short lines), `nextConcept` (concept id in this track, or `null`) | Bullet count; last step in the lesson. |
| `parsons` | `lang`, `task`, `lines` (3-10 `{id, code}`; `code` is one logical line, no newline, indentation included), `solutionOrder` (ids in correct order), `expectedOutput`, `explanation`, optional `normalize`, `acceptOrders` (up to 4 extra full permutations of the solution set), `distractors` (0-3 `{id, why}`) | Counts as do-class. See section 4a. |
| `order` | `question`, `items` (3-8 `{id, text}`), `solutionOrder` (permutation of all item ids), `explanation` | Counts as predict-class. Set rules only (no compile): ids and texts unique, solution is a permutation, presented order differs from the solution. Items must have one unambiguous order taught earlier in the same lesson. |
| `match` | `question`, `pairs` (2-6 `{id, left, right, why?}`), `options` (presentation order of all right values), `explanation`, optional `distractors` (0-3 extra right values) | Counts as predict-class. Set rules only: ids, lefts, and rights all unique; rights plus distractors disjoint; `options` is exactly that set as a permutation. Every pairing must be taught by an earlier step in the same lesson. |

## 4a. Parsons rules

- The player presents `lines` in authored array order (no runtime shuffle). That presented order, restricted to solution lines, must differ from `solutionOrder`, or the task is already solved and the checker fails the lesson.
- `lines` ids partition exactly into `solutionOrder` ids plus distractor ids. Every id unique and kebab-case.
- Joining `solutionOrder` line codes with newlines is the assembled program. The checker compiles and runs it and compares stdout to `expectedOutput` under `normalize`. Indentation is part of `code`, so write lines exactly as they should appear.
- Each `acceptOrders` entry must contain exactly the `solutionOrder` id set and is compile-run the same way; use it only for genuinely interchangeable lines (for example two closing braces whose indentation differs).
- Distractor probe: the checker inserts each distractor line after the first solution line and runs it. It must fail to compile, time out, or change the output. An inert distractor (comment, dead assignment the program never prints) fails the lesson, the same way an edit starter that already passes does. `why` explains on a wrong inclusion in the player.
- Keep one logical line per entry. A line split mid-expression produces a program that does not compile and the checker reports the compiler output with the step named.

## 5. Diagram rules

`kind` is one of `boxes`, `flow`, `stack`, `timeline`. Each node: `id`, `label` (keep to about 6 words), optional `sub` (about 8 words). Each edge: `from`, `to` (both must be node ids), optional `label` (about 4 words). Node ids unique. Every node must appear in at least one `highlights` entry (the union of all highlight arrays covers every node). `start` lists node ids highlighted on first view. Authors never supply pixel coordinates; order the `nodes` array to place them. Use a diagram only where text carries the idea badly (decision flow, execution order, rebinding, ownership, timing). Optional `stageNotes` is parallel to `visual.highlights` (same length, each at most 120 chars); the player shows the current note and the play/scrub controls narrate it. Optional `animate: true` transitions highlights between stages instead of cutting (checker requires at least 2 highlights; playback respects the learner reduced-motion setting).

## 6. Edit-step contract

The lesson JSON is the oracle; learner code is graded by behaviour tests, never by comparing code text to `solution`. `solution` is one sample answer that must pass. Both halves are checker-enforced:

- `solution` + `tests` must pass (exit 0).
- `starter` + `tests` must fail at least one test or not compile. A starter that already passes fails validation: "edit starter already passes tests".

Test file naming per language (profiles write learner code to a fixed temp layout):

| Track | Learner file (from `starter`/`solution`) | Test files in `tests[].files` | Package / import |
| --- | --- | --- | --- |
| Go | `main.go` | `main_test.go` declaring `package main`, calling the function/variable directly | same package, no import of the learner file |
| Rust | `src/lib.rs` | `tests/<name>.rs` (integration tests) | `use stepwise_tmp::...;` (the profile's temp crate is named `stepwise-tmp` in its `Cargo.toml`) |
| Dart | `main.dart` | `test/<name>_test.dart` | `import '../main.dart';` (relative import only) |

Test file paths must be relative and contain no `..` segments (the schema rejects them; Dart's `../main.dart` is inside the file *content*, not the path). Keep the function signature in `starter` identical to `solution` except for the body the learner must fix, and make the wrong starter wrong in an instructive way (for example, returns `0` or the wrong branch), not a syntax error, unless the lesson is explicitly about that error.

## 7. Acceptance rules: `normalize` and `acceptOutputs`

Output-bearing steps (`showCode`, `predict`, `run`, `fill`, `parsons`) accept an optional `normalize` object: `trim` (boolean; the checker trims by default), `sortLines` (boolean; compare sorted lines, for order-free output), `numericTolerance` (number or `null`; compare numbers token by token within tolerance). Use them only when the lesson's point is order-free or approximate output; otherwise omit `normalize` and keep exact `expectedOutput` / correct-choice text.

`run`, `predict`, and `fill` steps may also carry `acceptOutputs` (array of strings, at least 1 entry when present; not on `showCode`, `quiz`, or `edit`). List every accepted stdout, including the reference output. Checker rules:

- `run` / `fill`: actual stdout passes if it matches `expectedOutput` **or** any `acceptOutputs` entry, under the step's `normalize` rules.
- `predict`: actual stdout must match the correct choice text, **and**, when `acceptOutputs` is present, the correct choice (normalized) must itself be among the `acceptOutputs` entries (normalized). If the correct choice is not in the list, the checker fails the lesson naming predict/`acceptOutputs`.

Edit steps use neither field; their tests are the contract.

## 8. Draft, check, repair (max 3 rounds)

```sh
bun run content:check
```

Run from the app repo root. It validates the whole content tree: schema per file, id and concept references, concept-graph acyclicity, the sequence rule, word counts, file sizes, and compile-plus-run of every code-bearing step, every edit solution, and every edit starter.

1. Draft exactly one lesson (register it in the parent `module.json` `lessons` list first, or the checker never sees it).
2. Run `bun run content:check`. Paste its output into your working notes verbatim.
3. On failure, repair the draft from that verbatim output. This is one repair round. Re-run the full checker after each repair, not only the failing lesson.
4. Maximum 3 repair rounds per lesson. A lesson still failing after 3 rounds is omitted from the module (remove it from `module.json` `lessons`) and reported, never shipped broken and never silently dropped. Continue with the next lesson; do not stall the module on one lesson.
5. `bun run check` must also stay at 0 errors. Authoring needs no app-code changes; if you believe one is required, stop and report instead of editing app code.

## 9. Report format for a lesson that still fails

```text
LESSON FAILED after 3 repair rounds: <track>/<module>/<lesson>
Round 0 (initial draft): <checker verdict line>
Round 1: <what changed> -> <checker verdict line>
Round 2: <what changed> -> <checker verdict line>
Round 3: <what changed> -> <checker verdict line>
Final checker output (verbatim):
<paste the FAILURES lines for this lesson>
Disposition: omitted from module.json lessons list; module continues without it.
```

## 10. Review checklist (per module, Michael)

- Each lesson teaches one concept and lands in the stated minutes range when clicked through.
- Every prediction question can be answered from the steps before it.
- Every diagram shows the idea without the caption doing all the work.
- No copied text from official docs; lessons link to the docs in sources instead.
- One lesson per module is opened at phone width and completed with keyboard only (Tab, arrows, Enter, Space).

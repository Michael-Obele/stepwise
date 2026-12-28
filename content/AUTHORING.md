# Authoring lessons for Stepwise

Author one lesson at a time. A lesson is one JSON file. Never edit app code to make a lesson pass. Never start a dev server for authoring. The checker is the proof.

## 1. Read first, in this order

1. `content/<track>/track.json` — track id, `languageVersion`, profile name, module order.
2. The parent `module.json` — outcome sentence, concepts and their prerequisites, lesson order.
3. The previous lesson in the module (if any) — match its voice, step shape, and support level. Do not repeat its examples verbatim.
4. The official source pages listed in `sources` for the new lesson (2 to 4 per lesson, matching its concepts: reference or book chapters and specific pages, not bare homepages unless that page is the doc itself; every URL must be one you are confident exists, or leave it out of the lesson and mark it UNCONFIRMED in your plan message). Teach from these; paraphrase in your own words and link them. Never copy prose, examples, or exercise text from them. Official docs only: `go.dev/tour/...`, `pkg.go.dev/fmt`, `dart.dev/language/...`, `doc.rust-lang.org/book/chNN-...`, `docs.python.org/3/tutorial/...`, `docs.python.org/3/library/...`.

If a needed concept id or prerequisite is missing from `module.json`, stop and fix the module file first (concepts stay acyclic track-wide). Do not invent concept ids inside a lesson.

## 2. Lesson file rules

| Field | Rule |
| --- | --- |
| `schema` | `1` |
| `id` | matches the file name without `.json`, folder `lessons/`, kebab-case |
| `title` | short learner-facing title |
| `concept` | exactly one concept id from the parent module |
| `probe` | optional; `true` when this lesson is a concept test-out probe (see section 4e). Omit it otherwise |
| `exam` | optional; present only on exam lessons (see section 12): an object with `timeLimitMinutes` (1 to 180) and `passPercent` (1 to 100). Omit it on normal lessons |
| `prerequisites` | concept ids finished before this lesson unlocks it. For the first lesson of a concept, use that concept's prerequisites from `module.json`; for a later lesson in a concept an earlier lesson already teaches, use `[concept]`. Empty only for the first lesson of a track. Never require the concept this same lesson first teaches (that locks the lesson forever). |
| `minutes` | number, at least 1. Aim for 3 to 15 minutes; the checker sets no maximum |
| `steps` | at least 1 step. Aim for 6 to 14 steps; the checker sets no maximum and still enforces the section 3 sequence rule |
| `sources` | 2 to 4 official doc URLs only (see section 1), pages that really exist and match this lesson's concepts |

**Limits policy.** The checker enforces structure and safety only: the section 3 sequence rule, id and concept references, compile-and-run truth, the edit starter/solution contract, step-integrity rules (uniqueness, ranges, permutations), and a 2 MB lesson-file safety bound. Schema minimums still apply (for example at least 2 choices, at least 1 blank). Every count or length in this guide beyond those minimums is an aim, not a cap: authoring must not be bottlenecked by arbitrary maxima, because code runs on the learner's own machine.

Every step carries `say`: aim for at most 60 visible words, one idea, plain words. The checker sets no word-count limit; the schema allows up to 4000 characters as a sanity bound only. Aim to keep the file under 100 KB. Ids inside track/module/lesson files must match their folder/file names.

**The opening `say` (lesson opener).** The first step is the opener and the one `say` exempt from the 60-word aim. Write four beats in order: (1) a hook naming a concrete thing the learner cannot do yet or the finished output they are heading for; (2) a payoff sentence, "By the end of this lesson you will be able to ...", in observable terms drawn from the recap bullets and edit task, plus why it matters; (3) a bridge naming what the prerequisites already taught and the single new twist (for a track's first lesson, say plainly it starts from zero); (4) a short roadmap of what the learner will do in order, then at most 2 to 3 new terms defined in plain words with no syntax yet. Aim for 90 to 140 words under 8 minutes and 130 to 200 words at 8 minutes or more; never over 250 words. The opener previews terms only: no solution code, and it never introduces a construct for graded use. An exam opener states what will be tested without revealing answers. A probe opener never teaches: hook, goal, and bridge only, with no definitions. Opener words count in the honest-minutes estimate, so set `minutes` after writing it.

`say` may use the markdown-lite subset (capability slice 1): backtick spans for inline code, `**bold**` spans, and lines starting with `- ` as a bullet list (at most 4 bullets, one line each). Nothing else: no headings, links, tables, or raw HTML tags. The checker rejects unmatched backticks or `**`, `](` link syntax, a line starting with `#`, more than 4 bullets, and HTML tags; messages name the step. The 4000-character schema bound counts literal characters, markup included. Example: "The loop keeps only `for count < 3`, so the body must move `count`." Generic-type text such as `<String>` is plain text and stays legal; only real HTML tags are rejected. (The former word-count sentence is gone: no checker word limit remains.)

**Docs for stuck learners.** Every lesson carries 2 to 4 official `sources`. When a `whyChosen`, `whyOthers`, blank `why`, parsons or order `explanation`, match `why`, or spotbug `explanation` explains an error or a language rule, end that field with a source link to the matching official page, formatted `[Rust Book: Slices](https://doc.rust-lang.org/book/ch04-03-slices.html)` (the doc's own short name for other languages), and include that page in `sources`. Never put link syntax in `say` text. For an `edit` step that commonly trips learners (return type, signature, borrow, or a compiler-enforced rule), name the doc page to read when stuck by title in the `say` text, because `say` cannot contain links; the player shows the lesson's sources as a "Docs for this lesson:" line above the editor, so the named doc is one click away. The checker warns (non-failing) on any lesson with missing or empty `sources`: "lesson has no sources; add official doc links".

## 3. Sequence rule (checker-enforced)

In order, every lesson must contain:

1. At least one teach step (`showCode` or `diagram`) before any predict-class step.
2. At least one predict-class step after the first teach step and before the first `run` step. Predict-class: `predict`, `quiz`, `match`, `order`, `trace`, and `recall` when it is not the last step.
3. At least one do-class step (`fill`, `edit`, or `parsons`). `spotbug` satisfies no slot; it is enrichment between predict and do.
4. `recap` as the last step, or `recall` as the last step in the closing role (it carries `nextConcept`). A closing `recall` does not count as the predict-class step in rule 2.

Support fading across a module (authoring rule, not checker-enforced): early lessons lean on complete `showCode` plus `fill`; middle lessons add `edit` with a working-shaped starter; the module's final lesson states its edit task as a spec sentence with a starter that is only a skeleton. Never jump from full examples straight to a blank page inside one lesson. Fade by module position: complete worked examples in early modules; in later modules show skeleton or completion-first examples (signature and setup shown, body completed in `fill` or `edit`). Put recall before recap for the core rule in most lessons.


### Beginner coverage rules (checker warnings, R1-R8)

The checker emits these as WARN lines (non-failing in this slice; shipped lessons still exit 0). Treat each warning as a real defect: fix the lesson, do not ignore the warning.

- First use in graded code: a watchlist token (for example Go :=, defer, func(, Rust pub , ->, ::, unwrap(, Dart ?., ??, =>, Python def, None) whose first track appearance is inside a graded step (predict, quiz, fill, trace, edit, run) with no gloss in the lesson warns once per token. Gloss at first use in at most 10 plain words; never debut a token in an edit starter.
- Why links: a lesson whose why fields carry no source link warns, as does a why that states a rule (panics, cannot, must, only when, never, always) with no link, or a linked URL missing from sources. End every whyChosen with its matching source link; link whyOthers, blank why, and explanation when they state a rule.
- Source quality: duplicate source pages (after stripping #anchor and trailing slash), bare pkg.go.dev package roots with no #symbol anchor, bare dart.dev roots, and go.dev tutorial roots beyond module 0 all warn. List unique pages and at least one symbol-anchored reference.
- Honest minutes: declared minutes more than 40% (and at least 2 minutes) away from round(learnerWords/45 + displayCodeLines/6 + editSolutionLines/4) warns. Learner words count say, task, why/explanation, and choices; display code lines count showCode/run/predict code plus edit starter lines; edit solution lines count the solution (or sum of solutionFiles).
- Fill why: a fill blank why that does not mention each wrong choice warns, as does a why under 6 words per choice. Name each wrong choice failure mode in separate clauses.
- Edit shows output: an edit starter function with no earlier step code showing its output warns, and each watchlist token the solution introduces unseen warns. Show the function earlier, keep the solution to at most one unseen construct, and name shape changes (closure to method, Lock to defer, value to pointer) in the edit say.
- Diagram budget: more than 1 diagram before the first showCode/predict step, or more than 2 diagrams in a lesson, warns. Diagrams do not count as construct teaching.
- False absolutes: recap bullets or why fields using always, never, every, or only warn once per lesson with a count. Restate only shown facts, scoped to what the lesson showed.

## 4. Step types and fields

Only these eighteen types exist: `say`, `showCode`, `predict`, `run`, `edit`, `fill`, `quiz`, `diagram`, `labelDiagram`, `diagramSpotbug`, `stageOrder`, `recap`, `parsons`, `order`, `match`, `trace`, `spotbug`, `recall`. A step type not in `src/lib/content/schema.ts` is invalid. Unknown fields are silently stripped by the schema, so a field the checker never reads proves nothing.

Showcase: the `/lesson-types` route renders one live example of each of the eighteen types. Authors and AI tools should use these eighteen names as the vocabulary when they brief or build lessons, and link learners to that page when a name needs a demonstration.

**Thin types, preview-grade (verified 2026-12-13):** `trace`, `parsons`, `recall`, `order`, `spotbug`, and `match` are supported but preview-grade; at time of writing `content/` holds 1 to 2 authored instances each for trace (2), recall (1), order (1), spotbug (1), and match (1), and 4 for parsons.
Prefer established types (`say`, `showCode`, `predict`, `quiz`, `fill`, `run`, `edit`, `recap`, `diagram`) for new packs unless the lesson pedagogy specifically fits a thin type.
When using a thin type, a scoped checker PASS on that lesson is required proof.

| Type | Required fields beyond `type`/`say` | Checker behaviour |
| --- | --- | --- |
| `say` | none | Markdown-lite and safety checks only (section 2); no word-count limit |
| `showCode` | `lang`, `code`, `focus` (array of `{lines:[from,to], note, goal}`, 1-based lines; `goal` is required on every focus entry: a 2 to 6 word verb phrase naming that range's subgoal (aim for at most 80 chars; schema allows 320)) | Always set `expectedOutput`: the checker compiles and runs `code` and compares trimmed stdout. Without `expectedOutput` the checker skips the run, so an unverified example can slip in. The checker fails any focus entry with no `goal` (subgoal label required). The player shows `goal` as the heading above `note`. |
| `predict` | `lang`, `code`, `question`, `choices` (at least 2, unique; aim for 2 to 4), `answerIndex`, `whyChosen`, `whyOthers` (exactly one line per wrong choice) | Runs `code`; `choices[answerIndex]` must equal the actual trimmed stdout. |
| `run` | `lang`, `code`, `expectedOutput`, `note`, optional `argv` (at most 8 strings), optional `stdin` (at most 10 KB) | Runs `code` with `argv`/`stdin` fed through (no shell); stdout must match `expectedOutput` under `normalize`. The player shows editable argument and stdin inputs when either field is present. |
| `fill` | `code` with `{{blankId}}` markers, `expectedOutput`, `blanks` (at least 1; each `id`, `choices` at least 2 (aim 2 to 4), `answerIndex`, `why`). No `lang` field on fill. | Substitutes each blank's chosen choice, then compiles, runs, and compares to `expectedOutput`. |
| `quiz` | `question`, `choices` (at least 2, unique; aim for 2 to 4), `answerIndex`, `whyChosen`, `whyOthers` (one per wrong choice) | Shape only: unique choices, answer in range, `whyOthers` length. No code runs, so every quiz claim must be taught by an earlier step in the same lesson. |
| `edit` | `lang`, `task` (one sentence), `tests` (at least one `{name, files}`), plus exactly one representation: legacy `starter`/`solution`, or files mode `starterFiles`/`solutionFiles` (each a record of path to content, at most 8 files and 20 KB each) | See section 6. The authored code must pass, the starter must fail. The schema XOR rule and the checker both reject both representations or half of either pair, naming the rule. |
| `diagram` | `caption`, `visual{kind, nodes, edges, start, highlights}`, optional `stageNotes` (one string per highlight advance, parallel to `highlights`), optional `animate` (boolean) | See section 5. |
| `labelDiagram` | `question`, `caption`, `visual{kind, nodes, edges, start, highlights}` (same rules as `diagram`), `why`, optional `distractors` (label strings that belong on no node) | See section 5. Node labels are the answers and must be unique; distractors unique and disjoint. Predict-class and exam-graded. |
| `diagramSpotbug` | `question`, `caption`, `visual{kind, nodes, edges, start, highlights}` (same rules as `diagram`), `flaw` (exactly one of `nodeId` or a `from`/`to` pair naming an authored edge), `whyChosen`, `whyOthers` (exactly 1 entry, shown for any wrong pick), optional `hint` | See section 5. The diagram is shown labelled with exactly one flaw; the learner clicks the flawed box or arrow, then checks. Predict-class, exam-graded, and counts in the diagram budget. |
| `stageOrder` | `question`, `caption`, `visual{kind, nodes, edges, start, highlights}` (same rules as `diagram`), `solutionOrder` (node ids; a permutation of ALL node ids), `why` | See section 5. The learner taps the labelled boxes in the correct sequence (badges number the taps), then checks. Predict-class, exam-graded, and counts in the diagram budget. |
| `recap` | `bullets` (at least 3 short lines; aim for 3 to 5), `nextConcept` (concept id in this track, or `null`) | Bullet count; last step in the lesson. |
| `parsons` | `lang`, `task`, `lines` (at least 3; aim for 3 to 10 `{id, code}`; `code` is one logical line, no newline, indentation included), `solutionOrder` (ids in correct order), `expectedOutput`, `explanation`, optional `normalize`, `acceptOrders` (extra full permutations of the solution set; aim for at most 4 extra), `distractors` (any number of `{id, why}`; aim for 0 to 3) | Counts as do-class. See section 4a. |
| `order` | `question`, `items` (at least 3; aim for 3 to 8 `{id, text}`), `solutionOrder` (permutation of all item ids), `explanation` | Counts as predict-class. Set rules only (no compile): ids and texts unique, solution is a permutation, presented order differs from the solution. Items must have one unambiguous order taught earlier in the same lesson. |
| `match` | `question`, `pairs` (at least 2; aim for 2 to 6 `{id, left, right, why?}`), `options` (presentation order of all right values), `explanation`, optional `distractors` (any number of extra right values; aim for 0 to 3) | Counts as predict-class. Set rules only: ids, lefts, and rights all unique; rights plus distractors disjoint; `options` is exactly that set as a permutation. Every pairing must be taught by an earlier step in the same lesson. |
| `trace` | `lang`, `code`, `expectedOutput`, `frames` (at least 2; aim for 2 to 8 `{afterLine, vars (at least 1; aim for 1 to 6 {name, value, expr?}), note?}`), `questionFrame`, `questionVar`, `question`, `choices` (at least 2; aim for 2 to 4), `answerIndex`, `whyChosen`, `whyOthers`, optional `normalize`, `probeCode` | Counts as predict-class. See section 4b. |
| `spotbug` | `lang`, `question`, `code` (at least 2 lines), `bugLine`, `fixedCode`, `expectedOutput`, `explanation`, optional `hint`, `normalize` | Satisfies no slot. See section 4c. |
| `recall` | `mode` (`choice` blank `{id, choices, answerIndex, why}`, or `text` blank `{id, accepted (at least 1), model, hint?}`), `template` with at least 1 `{{blankId}}` marker (aim for 1 to 3), `nextConcept`, optional text-mode `normalize` | Mid-lesson counts as predict-class; as the last step it replaces `recap`. See section 4d. |

### Warning-free success samples (checker-enforced)

Every shipped success sample must also run with empty stderr. The checker fails a success-path run that prints the expected stdout but leaves warnings on stderr (for example Rust `unused_assignments`), naming the lesson, step, and first stderr line. That covers `showCode` code with `expectedOutput`, `predict` code, `run` code, `fill` code with the correct choices substituted, assembled `parsons` programs (`solutionOrder` and `acceptOrders`), `trace` code, `spotbug` `fixedCode`, and `demo.main` runs (already stderr-gated). Leave no unused assignments, imports, or variables, and read every binding before reassigning it or letting it go out of scope: print a mutable variable's first value before reassigning it, or declare the binding and assign after. Hand-check this while drafting (section 8), the same way you hand-check stdout.

The only exception is intentional-error code that is the exercise itself: a `spotbug` buggy program, a `parsons` distractor probe, and an `edit` starter that must fail its tests. Those executions stay outside the guard by construction. A warning-causing pattern may appear there only when the warning or failure is the bug being taught, never in a success sample.

## 4a. Parsons rules

- The player presents `lines` in authored array order (no runtime shuffle). That presented order, restricted to solution lines, must differ from `solutionOrder`, or the task is already solved and the checker fails the lesson.
- `lines` ids partition exactly into `solutionOrder` ids plus distractor ids. Every id unique and kebab-case.
- Joining `solutionOrder` line codes with newlines is the assembled program. The checker compiles and runs it and compares stdout to `expectedOutput` under `normalize`. Indentation is part of `code`, so write lines exactly as they should appear.
- Each `acceptOrders` entry must contain exactly the `solutionOrder` id set and is compile-run the same way; use it only for genuinely interchangeable lines (for example two closing braces whose indentation differs).
- Distractor probe: the checker inserts each distractor line after the first solution line and runs it. It must fail to compile, time out, or change the output. An inert distractor (comment, dead assignment the program never prints) fails the lesson, the same way an edit starter that already passes does. `why` explains on a wrong inclusion in the player.
- Parsons bridge: place a parsons step assembling a function before an `edit` step that writes the same or a similar function, and include a distractor line in that parsons step.
- Keep one logical line per entry. A line split mid-expression produces a program that does not compile and the checker reports the compiler output with the step named.

## 4b. Trace rules and the probe method

- `code` itself must run to `expectedOutput`; the checker runs it unchanged first.
- Frames: `afterLine` values strictly increasing and inside `code`. Var names unique per frame. `questionVar` must be a var in the question frame, and `choices[answerIndex]` must equal that var's `value` (normalized). Wrong choices should differ by one traced step (the pre-increment value, the previous iteration total).
- The checker verifies every snapshot by running a probe program that emits `TRACE|<frameIndex>|<name>|<value>` lines after each frame's `afterLine`, in descending line order. Templates per track profile:
  - Go (`go-run`): `fmt.Println("TRACE|...|", expr)`, injecting `import "fmt"` after the package line when the code lacks it.
  - Dart (`dart-run`): `print('TRACE|...' + (expr).toString())`.
  - Rust (`rust-run`): `println!("TRACE|...|{}", expr)`.
  - Python (`python-run`): `print("TRACE|...|" + str(expr))` inserted after the frame line with that line's indentation; no import is needed.
  - `expr` defaults to the var `name`; author it when the value must be read through a different expression.
- **First-emission semantics (spike-proven):** a checkpoint inside a loop emits once per iteration. The checker takes the first emission per frame and var as the snapshot, and warns on later emissions. So a loop-body frame claims the first-iteration value unless you supply `probeCode` that guards emission to the intended iteration.
- Supply `probeCode` (checker-only, never shown) when synthesis cannot observe the value: Rust after a move (printing the moved name fails to compile; print before the move, or print the new owner under its own frame/var), Go shadowing (insert the probe in the scope that owns the value, or capture both scopes in `probeCode`), or a checkpoint on a closing-brace line whose var lives inside the block. A probe compile failure, a missing emission, or a value mismatch fails the lesson naming the frame, line, and var. Spike results: Go, Dart, and Rust synthesized probes pass on ordinary loop programs; Rust after-move shapes require `probeCode`; Go shadowed names are observable only from an in-scope insertion.

## 4c. Spotbug rules

- `fixedCode` must compile and run to `expectedOutput`, and must differ from `code` only on `bugLine` (same line count; every other line identical after trimming trailing whitespace).
- The buggy `code` must fail to compile or produce output that does not match `expectedOutput` under `normalize`. A buggy program that already prints the expected output fails the lesson: the bug proves nothing.
- Prefer a wrong-output bug over a syntax bug unless the lesson is about that error.
- `hint` (aim for at most 120 chars; schema allows 480) shows after the first wrong pick; `explanation` shows after a correct pick, reveal, or skip.

## 4d. Recall rules

- `template` holds at least 1 `{{blankId}}` marker (aim for 1 to 3); the marker set must equal the blank id set, each exactly once.
- Choice mode: each blank is `{id, choices (at least 2 unique; aim for 2 to 4), answerIndex, why}`; correct means the chosen index equals `answerIndex`.
- Text mode: correct means the learner text equals an `accepted` entry after normalization (trim, collapse whitespace, case-fold unless `normalize.caseFold` is false, strip trailing sentence punctuation unless `normalize.stripPunctuation` is false; both default true). No fuzzy, substring, or LLM grading. Keep text blanks short (one to five words) and list common paraphrases in `accepted` (no checker maximum). `model` (aim for at most 120 chars; schema allows 480) must itself be an accepted answer after normalization, so the reveal can never show an answer the checker would mark wrong.
- Attempt-then-reveal: Check grades per blank; a wrong blank can be retried; Reveal is available after a committed check and is recorded as revealed, never correct.
- As the last step, `recall` replaces `recap`: it carries `nextConcept` (must exist in the track, or `null`) and the player shows the lesson sources and Finish, exactly as `recap` does.

## 4e. Fading ladder and test-out probes

Guidance must fade per concept, not per learner. Evidence: the expertise reversal effect. High assistance helps learners with low prior knowledge on a concept and hinders learners who already have it (meta-analysis: d = 0.505 for low prior knowledge with high assistance, d = -0.428 for high prior knowledge; see research-lessons.md, Claim 1a). The same person is usually expert on some concepts in a track and a novice on others, so adaptivity is routed per concept, by performance, never by a global beginner or advanced label. This section is guidance for new lessons and new probes. It does not retrofit lessons that already ship.

### Fading ladder across a concept's lessons

Order the lessons that teach one concept as a ladder. Each later lesson starts one rung lower than the lesson before it. Fade inside a concept across lessons; do not repeat the identical worked-first sequence in every lesson of the concept.

| Rung | Learner does | Typical steps |
| --- | --- | --- |
| 1. Worked | studies a complete example | `showCode` with `focus`, then a predict-class check |
| 2. Completion | completes the missing last steps of a worked solution (backward fading: remove steps from the end first) | `fill`, `parsons` |
| 3. Blank with checklist | writes the code from a skeleton starter, with a short checklist or subgoal labels naming what to do | `edit` with a working-shaped starter plus checklist text in `say` or the task |
| 4. Independent | writes the code unaided from a spec sentence | `edit` with a bare skeleton or starter, no checklist |

Never jump from rung 1 straight to rung 4 inside one concept. A learner who fails a step at a rung returns to the top of that rung, not to the start of the track.

### Probe (test-out) authoring rules

A probe lets a learner who already knows a concept prove it and skip the ladder for that concept. Finishing a probe lesson records the same finished record as any other lesson teaching the concept, so the concept counts as finished and its dependents unlock through the existing progress logic. No separate probe progress exists.

- Designate a probe in two places: the concept in `module.json` gains `probeLessonId` (the lesson id), and that lesson gains `"probe": true`. The checker fails the track when `probeLessonId` names a missing lesson, a lesson teaching a different concept, or a lesson without `probe: true`. A `probe: true` lesson that no concept references is only a warning, for forward compatibility.
- A probe is a production task, not a quiz. The learner must write or complete code. Recognition steps (`predict`, `quiz`, `match`, `order`) never prove a concept on their own: a learner can recognise correct output and still be unable to produce code.
- Give the probe an `edit` step under the section 6 contract: `starter` fails its tests, `solution` passes them. The edit step is the decisive evidence; the surrounding steps still obey the section 3 sequence rule, because a designated existing lesson keeps its full shape.
- One concept only. The probe task must be solvable with the target concept plus its prerequisites alone. Its tests check only the target concept's behaviour. A probe that secretly needs a later concept fails good learners for the wrong reason.
- Keep the probe short. A learner who already knows the concept should clear it in a few minutes, like a first function in a new language, not re-sit the whole ladder.
- Designating an existing lesson as a probe needs no new content when that lesson already has an `edit` step for the concept and its `concept` field is the target concept. The first designations (Go `variables`, Dart `functions`, Rust `functions`) reuse existing edit lessons this way.

## 5. Diagram rules

`kind` is one of `boxes` (plain grid placement), `flow` (left-to-right columns by dependency), `stack` (vertical stack), `timeline` (one left-to-right row), `tree` (hierarchy built from edges), `grid` (fixed-column grid), `callstack` (vertical stack with the first node at the bottom), `sequence` (actors along the top with lifelines and messages in edge order), `states` (boxes grid with curved arrows), `memory` (a stack column beside a heap grid). Optional `cols` is for the `grid` kind only: 1 to node count, default `ceil(sqrt(node count))`. Each node: `id`, `label` (keep to about 6 words), optional `sub` (about 8 words), optional `region` (`stack` or `heap`; memory kind only, required on every node there). Each edge: `from`, `to` (both must be node ids), optional `label` (about 4 words), optional `dashed` (dashed arrow for returns/replies). Node ids unique. Every node must appear in at least one `highlights` entry (the union of all highlight arrays covers every node). `start` lists node ids highlighted on first view. Authors never supply pixel coordinates; order the `nodes` array to place them. Use a diagram only where text carries the idea badly (decision flow, execution order, rebinding, ownership, timing). Optional `stageNotes` is parallel to `visual.highlights` (same length, each aim for at most 120 chars; schema allows 480); the player shows the current note and the play/scrub controls narrate it. Optional `animate: true` transitions highlights between stages instead of cutting (checker requires at least 2 highlights; playback respects the learner reduced-motion setting).

`labelDiagram` reuses the same visual, but node labels are hidden and are the answers: they must be unique, `distractors` are extra label strings that belong on no node and must be unique and disjoint from node labels, and the learner places every label before checking (wrong placements stay outlined, never silently fixed). It is a predict-class, exam-graded step and does not count as the teach step; every placement must be taught by an earlier step in the same lesson.

`diagramSpotbug` shows the labelled diagram with exactly one flaw: `flaw` is an XOR of `nodeId` (the flawed box) or a `from`/`to` pair naming an authored edge (the flawed arrow), and the learner clicks the flawed node or arrow, then checks. It is a predict-class, exam-graded step and counts in the diagram budget; every fact needed to spot the flaw must be taught by an earlier step in the same lesson.

`stageOrder` shows the labelled diagram and the learner taps the boxes in the correct sequence (numbered badges show the taps; tapping a placed box removes it). `solutionOrder` must be a permutation of all node ids and must differ from the authored nodes order, so the presented diagram never starts already solved. It is a predict-class, exam-graded step and counts in the diagram budget.

## 6. Edit-step contract

The lesson JSON is the oracle; learner code is graded by behaviour tests, never by comparing code text to `solution`. `solution` is one sample answer that must pass. Both halves are checker-enforced:

- `solution` + `tests` must pass (exit 0).
- `starter` + `tests` must fail at least one test by assertion (a wrong return value or wrong output). A starter that already passes fails validation: "edit starter already passes tests".
- Starter compile gate (checker-enforced, all languages, legacy and files mode): the starter must compile cleanly, warning-free by construction (no unused imports, and no unused assignments or variables left dangling), and fail by assertion. Ship placeholder bodies with the correct signature, for example a body returning `0`, `None`, or an empty value, so the starter runs to a clean assertion failure. The checker fails a starter whose test result shows a compile or syntax error ("edit starter must compile and fail by assertion, not by compile error"), naming the lesson, step, and first compile error line.

Test file naming per language (profiles write learner code to a fixed temp layout):

| Track | Learner file (from `starter`/`solution`) | Test files in `tests[].files` | Package / import |
| --- | --- | --- | --- |
| Go | `main.go` | `main_test.go` declaring `package main`, calling the function/variable directly | same package, no import of the learner file |
| Rust | `src/lib.rs` | `tests/<name>.rs` (integration tests) | `use stepwise_tmp::...;` (the profile's temp crate is named `stepwise-tmp` in its `Cargo.toml`) |
| Dart | `main.dart` | `test/<name>_test.dart` | `import '../main.dart';` (relative import only) |
| Python | `main.py` | `test_*.py` at the temp root (for example `test_main.py`), using `unittest` | `import main` (for example `from main import add`) |

Python profiles: `python-run` writes learner code to `main.py` and runs `python3 main.py`; `python-test` writes `main.py` plus the test files and runs `python3 -m unittest discover -s . -p "test_*.py" -v`. Test files live at the temp root and import the learner module as `main`.

Test file paths must be relative and contain no `..` segments (the schema rejects them; Dart's `../main.dart` is inside the file *content*, not the path). Keep the function signature in `starter` identical to `solution` except for the body the learner must fix, and make the wrong starter wrong in an instructive way (for example, returns `0` or the wrong branch), not a syntax error. The starter compile gate has no exception for a lesson about that error: a starter that fails only because it does not compile fails the checker.

### Files mode (multi-file edit steps)

A files-mode edit step replaces `starter`/`solution` with `starterFiles`/`solutionFiles` records. Rules:

- Exactly one representation: legacy `starter`+`solution` XOR `starterFiles`+`solutionFiles`. Both, either alone, or a half-pair fails schema validation and the checker with the XOR rule named.
- At most 8 files per record, at most 20 KB each. Paths follow the same traversal rules as test files: relative, no `..` segments, no leading `/`.
- The player shows a file-tab editor (one textarea per file, state per path); check runs the learner files as a project overlay written into the runner temp root before the test files. Legacy single-file steps render the old editor unchanged.
- Checker semantics are the same contract, per file set: `solutionFiles` + tests must pass, `starterFiles` + tests must fail by assertion. A files-mode starter that already passes fails validation exactly like a legacy one, and a files-mode starter that does not compile fails the starter compile gate exactly like a legacy one (all languages, files mode included).
- Profile scaffolding still lands first (Go `go.mod`, Rust `Cargo.toml`, Dart `pubspec.yaml`), then your files, then test files; a starter file with the skeleton name (for example `main.go`) replaces that skeleton content. Omit `go.mod` from Go starter files: the profile writes its own (`module stepwise-tmp`, `go 1.25`), and the same content in your record is harmless but pointless.
- Rust files mode means `src/lib.rs` plus the modules it declares (with `mod` lines); Dart means `main.dart` plus relative imports; Python means `main.py` plus the modules it imports. Go multi-file packages are just more `.go` files in `package main`.

### Demo main (runnable entrypoint for library-style edit steps)

When edit code has no entrypoint of its own, learners cannot run it: Run would have nothing to execute. In every language (Rust `pub fn` with no `fn main`, a Go package-main helper with no `func main`, Python defs with no `__main__` guard, Dart helpers with no `void main`), such a step MUST carry `demo: { main, inputs? }`:

- `demo.main`: 1 to 16000 characters. A full entrypoint snippet for the language that reads test values from stdin, one line per `inputs` entry in declared order, calls the lesson code, and prints the result. Aim under about 60 lines.
- `demo.inputs`: at most 6 objects `{ id, label, default? }`. `id` is kebab-case; `label` (1 to 80 characters) is shown as the field label in the player; `default` is optional (at most 500 characters) and seeds the field.
- The player shows one labelled text input per entry above the action bar, persists the values per lesson step, and feeds them to the demo as stdin lines (a cleared field is an empty line). The demo code itself never appears in the editor.
- The checker runs `demo.main` against the `solution` (files mode: against `solutionFiles`) with stdin set to the input defaults joined by newlines (an absent default is an empty line; zero inputs means empty stdin) and fails unless it runs clean with exit 0. Defaults must be safe, non-panicking values that produce readable output.
- Omit `demo` entirely when the starter already has a main. The checker fails both ways: entrypoint-less code without a demo fails with "add demo.main so learners can run this code", and a demo on code that already has a main fails with "demo is ignored when code has a main; remove it".

Per language, as the runner lays the demo out: Rust `demo.main` is the contents of `src/main.rs` and MUST use the lib crate (`use stepwise_tmp::...`); the lesson code becomes `src/lib.rs`. Go `demo.main` is the contents of an extra `package main` file with its own `func main`, written as `demo_main.go` beside the lesson files (an empty `func main() {}` stub in the lesson files is removed for the demo run; a real main there collides and the compile error surfaces). Python `demo.main` is appended to `main.py` after the lesson code, under an `if __name__ == "__main__":` guard. Dart `demo.main` is appended to `main.dart` and defines `void main()`.

## 7. Acceptance rules: `normalize` and `acceptOutputs`

Output-bearing steps (`showCode`, `predict`, `run`, `fill`, `parsons`, `trace`, `spotbug`) accept an optional `normalize` object: `trim` (boolean; the checker trims by default), `sortLines` (boolean; compare sorted lines, for order-free output), `numericTolerance` (number or `null`; compare numbers token by token within tolerance). Use them only when the lesson's point is order-free or approximate output; otherwise omit `normalize` and keep exact `expectedOutput` / correct-choice text.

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

- Each lesson teaches one concept and lands in its stated minutes when clicked through.
- Every prediction question can be answered from the steps before it.
- Every diagram shows the idea without the caption doing all the work.
- No copied text from official docs; lessons link to the docs in sources instead. Every lesson carries 2 to 4 official sources, and why or explanation fields that explain an error or rule end with the matching source link.
- One lesson per module is opened at phone width and completed with keyboard only (Tab, arrows, Enter, Space).

## 11. Custom and deep-dive lessons

A custom lesson goes inside an existing track and module. It imports through the same dashboard import as a whole new track, provided the pack includes the updated parent `module.json` (section 11, step 4). Two shapes exist:

| Shape | Concept field | Prerequisites | Module change |
| --- | --- | --- | --- |
| Deep-dive on one subtopic | an existing concept id from the parent module | `[that concept]` (an earlier lesson already teaches it) | register the lesson id only |
| New concept appended to the module | the new concept id, added to `module.json` first | the new concept's prerequisites from `module.json` for its first lesson; `[concept]` for later lessons in it | add the concept (acyclic, prerequisites are existing concept ids) and register the lesson |

Steps for a deep-dive or custom lesson:

1. Read the track, the parent `module.json`, and the existing lesson(s) for the target concept (section 1). Pick exactly one module and one concept. Scan that concept's lessons so the new lesson goes deeper on one subtopic instead of repeating an example.
2. Number the file with the next number in the module folder: the highest existing lesson number plus one, two digits (for example `06-...` after `05-...`). The lesson `id` matches the file name without `.json`.
3. Draft the lesson like any other (sections 2 to 7). A deep-dive proves its one subtopic with a `trace`, `spotbug`, `fill`, `edit`, or `parsons` step; every claim in code must be one the checker compiles and runs. For compiler-rule topics (for example borrow-checker behaviour), claim only what the checker actually ran; if the motivating example will not compile, pick a neighbouring subtopic whose example does compile and name the file for what it teaches.
4. Register the lesson id in the parent `module.json` `lessons` list, in teaching order: directly after the lessons of its concept (at the end of the module list when the concept is the module's last). **Include the updated `module.json` in the import pack.** Without it the app never learns the lesson exists, and the checker never sees it.
5. Run `bun run content:check` (section 8). The new lesson passes or the pack does not ship.

An exam lesson (section 12) is a custom lesson with the `exam` field added; the registration steps above are identical. A full new language is not a custom lesson: it is a new track folder and needs a runner profile before its code steps run (see the skill's Toolchain profiles section).

## 12. Exam lessons

An exam lesson is a normal lesson (schema 1, same sequence rule, same compile verification: no exemption anywhere) with one additive field:

| Field | Rule |
| --- | --- |
| `exam.timeLimitMinutes` | number, 1 to 180 |
| `exam.passPercent` | number, 1 to 100 |

Checker rule (in addition to every normal rule): an exam lesson must contain at least 3 graded steps. Graded types: `predict`, `quiz`, `fill`, `edit`, `parsons`, `order`, `match`, `trace`, `spotbug`, `recall`. Aim for 5 or more so one slip does not decide the exam.

Player behaviour (what the learner experiences):

- The header shows an **Exam** badge and a countdown timer (`mm:ss`, updating once a second). At 60 seconds remaining a polite announcement warns once; the visible timer itself is not announced every second.
- Feedback is deferred until submission. `predict`, `quiz`, `fill`, `match`, `order`, `parsons`, `trace`, `spotbug`, and `recall` steps show no correctness verdict, no explanation, and no hints; Reveal and Skip buttons are hidden. An `edit` step is the exception: its Check still runs the tests and shows the result, because running code is the exam. Its Skip button and learner-attested submit are hidden in exam mode.
- At the `recap` step (or a closing `recall`) the primary button reads **Submit exam** instead of Finish lesson.
- The score is first-attempt based. Denominator: every graded step in the lesson. A step counts correct only when its first submitted answer was fully correct:
  - `predict`, `quiz`, `trace`: the first pick was the correct choice.
  - `fill`, `match`, `parsons`, `order`, `trace` (check steps), `spotbug`, `recall`: the first Check was fully correct.
  - `edit`: the first Check passed its tests.
  - Retrying a step inside the exam never rewrites the first attempt. Steps never submitted count wrong; if the timer expires, current answers are graded the same way as the fallback.
- Percent is the rounded share correct. At or above `passPercent` the exam passes: a finished record is written exactly like a normal lesson (concept credit works through the existing progress logic) and the primary action becomes Next lesson. Below it, no finished record is written and the primary action is **Retry exam**, which clears the in-session answers for this lesson and restarts the timer. Persisted answer picks from ordinary lesson visits may still be restored on reload; that is accepted behaviour, not a scoring path.
- Timer expiry auto-submits with the answers as they stand and shows the same score screen.
- The preview route renders exam lessons in exam mode too (same badge, timer, and deferred feedback), so an author can sit the exam before registering it.

Authoring guidance: teach everything the exam asks about in an earlier step of the same lesson (or a prerequisite lesson), because the learner gets no hint and no second-chance feedback. Design each graded step so the first submitted answer is a meaningful measure; do not rely on retry-until-correct loops.

Mini-game templates (authoring guidance only; no new schema, each is an exam lesson built from existing step types):

| Template | Recipe |
| --- | --- |
| trace-race | exam lesson whose graded chain is `trace` and `predict` steps over one program family; short time limit suits the race |
| reorder-race | exam lesson whose graded chain is `parsons` steps (assemble the program against the clock) |
| bug-hunt | exam lesson whose graded chain is `spotbug` steps (find the buggy line under time pressure) |

Every template still obeys the section 3 sequence rule, so each opens with a teach step before the first graded step. Tune `timeLimitMinutes` and `passPercent` to the template (short limits and a 70 to 80 pass mark are sensible starting points, not checker rules).

## 13. Project archetypes (lessons beyond syntax)

Project lessons stretch one idea across a concept arc: each lesson still obeys the section 3 sequence rule on its own (teach, then predict-class, then do, then recap), and the arc carries over through concept prerequisites and through starter files that grow lesson by lesson. Minutes and step counts have no checker maximum (only the 2 MB lesson-file safety bound), so declare honest minutes for a build-along lesson (20 to 30 is normal) instead of compressing it into the usual 15.

| Archetype | Shape | Engine needs |
| --- | --- | --- |
| Logic chain | algorithm built across 2 to 4 lessons, an `edit` at the end of each | nothing new; edit plus tests suffice |
| Mini app build-along | 3+ lessons, each adds one feature; learner code carries over | files-mode edit steps (section 6) |
| Microservice | HTTP handlers plus an in-memory store, integration tests | in-process tests; files mode for larger services |
| CLI tool | program with arguments or stdin, output assertions | `argv`/`stdin` on `run` steps (section 4) |
| Stateful exercise | persistence inside the exercise folder | folder check runs the native command in a real folder; player runs stay in-memory |

### Carry-over between arc lessons

The cumulative trick: lesson N's `solutionFiles` become lesson N+1's `starterFiles`, with only the new feature stubbed out. State that carry-over in the `say` text ("your finished store from lesson one") so the learner edits a known codebase instead of a cold one. Keep each lesson's delta small: one stubbed function or handler per lesson, everything else already working. The checker proves both halves every time, so a carry-over that accidentally already passes the new tests fails validation; stub the new behaviour to fail instructively (a placeholder 404 handler, a no-op `Set`), never a syntax error.

### Service lessons: test in-process, never spawn a server

Spawned-server checks (start the program, curl a port, kill it) are flaky by nature: port races, readiness sleeps, orphan processes. Every shipped service lesson tests in-process instead:

| Language | Pattern |
| --- | --- |
| Go | `net/http/httptest`: `httptest.NewRecorder` plus `httptest.NewRequest` driven through `ServeHTTP`. No listener, no port. |
| Dart | tests start a `dart:io` `HttpServer` on an ephemeral port in `setUp` and close it in `tearDown`, hitting it with a real HTTP client from the same test. |
| Rust | transport-free handler core: a request struct in, a response struct out, unit-tested with no sockets at all. A thin `main.rs` showing the socket wiring may sit in reading form (`showCode`), but the graded `edit` targets the core. |
| Python | call the handler callable directly with constructed request objects; no socket. |

Deterministic outputs only: a fixed short code, a seeded generator, injected clocks. If a test would need randomness, a wall clock, or a network, redesign the lesson around a smaller core.

### argv and stdin guidance

- `run.argv`: at most 8 strings, spawned without a shell, so an argument is exactly the string you author (spaces inside one string stay one argument). The player shows the authored arguments in an editable text input (space-separated words, or a JSON array for arguments containing spaces) and the learner can change them before running.
- `run.stdin`: at most 10 KB of text fed to the program's standard input, shown editable in the player. Prefer short, visible input (one to three lines) that the lesson text explains.
- Teach the contract before the run: say what the program reads from argv and stdin, then let the run prove the output. The checker feeds the authored `argv`/`stdin` exactly as written and compares stdout to `expectedOutput`, so a program that ignores its input and prints constant text still passes; author the code to genuinely read both, or the lesson teaches nothing.

### Exercise folders for project lessons

A files-mode edit step downloads as a folder containing every `starterFiles` entry, the visible tests, and a README with the native check command (`go test ./...`, `cargo test`, `dart test`). The companion folder-check runs that same native command in the real folder, so multi-file manual mode works locally with no companion change. Keep files small: multi-file snapshots duplicate code per lesson, and the authoring aim stays under 100 KB per lesson file even though the checker bound is 2 MB.

## 14. Single-file packs (`stepwise-pack`)

A pack is one JSON file that expands to the usual content files. It is the delivery format for AI-built curriculum: the builder emits one pack in chat, and the reader imports that single file instead of saving many files by hand. Writing the content files directly is still supported (sections 1 to 13); a pack and direct files land the same tree. Use a pack when the author has no repo access, when handing work to a reader through chat, or when a coding agent wants one artifact to review before anything lands on disk. Use direct files when editing many lessons in place inside a clone, where the checker loop is already local.

### Pack schema (version 1)

```json
{
  "kind": "stepwise-pack",
  "schema": 1,
  "track": { "schema": 1, "id": "python", "title": "Python", "languageVersion": "Python 3.12.3", "profile": "python-run", "modules": ["01-basics", "02-looping"] },
  "trackReadme": "# Python\nInstall notes\n",
  "modules": [
    {
      "schema": 1,
      "id": "02-looping",
      "title": "Looping",
      "outcome": "You can loop over a sequence and stop a loop on a condition.",
      "concepts": [{ "id": "for-loop", "title": "For loops", "prerequisites": ["hello"] }],
      "lessons": ["<full lesson objects>", "..."],
      "lessonIds": ["<full lessons list, existing modules only>"]
    }
  ]
}
```

| Field | Rule |
| --- | --- |
| `kind` | exactly `stepwise-pack` |
| `schema` | the number `1` |
| `track` | a FULL `track.json` object (section 2 track fields). Its `modules` list holds ALL module ids in teaching order, existing and new |
| `trackReadme` | optional markdown string, at most 200 KB. Written to `<track>/README.md` when present |
| `modules` | only the modules being written in this import (new or changed), each a full module object with `lessons` as lesson OBJECTS instead of id strings |
| `lessonIds` | optional, existing modules only. The FULL lessons id list for that module |

### Expansion rules

Expansion writes these files under the content root and nothing else. Nothing on disk is deleted.

| Written path | Source |
| --- | --- |
| `<track>/track.json` | `track`, always, in full |
| `<track>/README.md` | `trackReadme`, only when present |
| `<track>/modules/<module>/module.json` | the pack module fields, with `lessons` replaced by id strings (see `lessonIds` below) |
| `<track>/modules/<module>/lessons/<lesson>.json` | one file per lesson object in the pack module `lessons` |

The `lessonIds` rule protects partial updates. When a pack module carries `lessonIds`, expansion writes `module.json` `lessons` from `lessonIds`. A deep-dive pack into an existing module therefore carries the full existing list (copied from the current `module.json`) with each new id inserted in position, while `lessons` holds ONLY the new or changed lesson objects. `lessonIds` must list every lesson object id and contain no duplicates. When `lessonIds` is absent (the new-module case), expansion derives `module.json` `lessons` from the lesson object ids in order. Never omit `lessonIds` for an existing module: expansion would then drop every lesson you did not re-output from the module list.

For an existing module, reproduce the pasted `module.json` fields exactly (schema, id, title, outcome, concepts), changed only as the plan changes them. For an existing track, start from the pasted `track.json` and append or insert the new module ids; keep every other field.

If a pack is too long for one file or one reply, split it by module: one complete pack per module (`pack-1.json`, `pack-2.json`, ...), each with the same consistent full `track` object. Each part is independently importable and import order does not matter.

### Validation

`parsePack` in `src/lib/content/pack.ts` is the shared validator (browser, Node, and Bun; no filesystem access). It rejects, with a named error: invalid JSON; a `kind` other than `stepwise-pack`; a `schema` other than `1`; a track that fails the track schema, has a non-kebab `id`, or repeats a module id in `track.modules`; a `trackReadme` over 200 KB; a pack module whose id is not kebab, is duplicated, or is missing from `track.modules`; duplicate lesson ids within a module; a lesson that fails the lesson schema (the error names the module, the lesson index, and the lesson id); `lessonIds` that are duplicated, non-kebab, or missing a lesson object id; a module that fails the module schema once its `lessons` are resolved to id strings (this covers the `concepts` shape: `id`, `title`, `prerequisites`); more than 1000 expanded files; any expanded file over 1 MB. `expandPack` returns the same file list for an already parsed pack object and throws the same named errors. `isPackJson` is the cheap sniff the dashboard uses to tell a pack file from a loose lesson file. It scans the already-loaded file text for the `stepwise-pack` kind marker and deliberately has no size bound, so a valid pack whose total text runs over 4 MB still sniffs as a pack (each expanded file can still be under the 1 MB cap); `parsePack` then enforces the caps on the expanded files.

Note the two size bounds by path: the checker allows a 2 MB lesson file (section 2), while pack import caps each expanded file at 1 MB and a pack at 1000 files, matching the dashboard batch caps. A pack that needs bigger files should be written as direct files instead.

### Import paths

| Path | Command or action | Writes |
| --- | --- | --- |
| Dashboard | pick the single pack file in the import section (`src/routes/dashboard/+page.svelte`) | expanded files staged like loose files, then written by the companion into the local content folder |
| Clone CLI | `bun run content:import <pack.json> [contentRoot]` (content root defaults to `./content`) | expanded files under the content root, paths printed |

Dashboard paste box (one-paste shapes, not a pack): pasting one lesson JSON updates an existing id in place (track picker disambiguates; a Module picker pin must match or be Auto) or adds a new id to the module teaching its concept in the picked track, inserted after the last same-concept lesson, or to a pinned module that teaches the concept, with a plain error otherwise, and the `Add new module` pin rejects single lessons. Pasting one new-module `module.json` whose `lessons` are full lesson objects creates the module and appends it to `track.json` (track from the picker or the sole track), while a new id with lesson id strings or mixed lessons errors. Do not reintroduce manual `module.json` or `track.json` assembly for these single adds; the app derives that registration.

After either path, run `bun run content:check` in a clone for compile proof. Dashboard and CLI import prove structure and schema only; the checker still owns sequence, concept graph, and compile-and-run truth.

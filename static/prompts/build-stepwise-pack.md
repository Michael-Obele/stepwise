Build a Stepwise curriculum pack for me: JSON lesson files I can import into the Stepwise app on my own machine. Follow every rule below exactly. If a rule here conflicts with something you planned, the rule wins.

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
Do not start generating. Begin with STEP 0: ask the seven intake questions in one message with your recommendations marked, then wait for my answers or a go.

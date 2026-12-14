Build a Stepwise curriculum pack for me as plain text in this chat. Follow every rule below exactly. If a rule here conflicts with something you planned, the rule wins.

YOUR SITUATION, PLAINLY
You have no access to my computer, my files, or my tools. You can only reply with text here. I will save the pack file you output, expand it on my own machine, check it, and paste any failures back to you. Nothing you output runs anywhere until I do that. You have no way to check whether a web link still works, and no way to try code yourself, so you must write for certainty: simple code, outputs you have worked out line by line, and only facts and links you are sure about.

STEP 0: ASK FIRST, GENERATE NOTHING YET
Before generating anything, ask me these questions in ONE message with your recommendation marked for each, then wait for my answers or a "go" accepting your recommendations:
(1) Mode: (A) new language track, (B) continue an existing track with new modules, (C) deep-dive lesson(s) inside an existing module, (D) exam lesson, (E) mini-game lesson (trace-race, reorder-race, or bug-hunt).
(2) Language or track: for a new track name the language; for modes B, C, D, and E name the existing track (dart, go, rust, python, or an imported one).
(3) Scope: exact topics and subtopics to cover, anything to exclude, and any preferred official docs you already use (a reference, book, or docs site you want lessons to link to; say none and I will pick official pages).
(4) Learner level: complete beginner, knows another language, or advanced. This sets worked-example depth.
(5) Amount: number of lessons or modules, and rough minutes for each lesson.
(6) New language only: the official install URL and the verify command you are confident about from the official documentation, your recommendation on whether a trackReadme string (written to the track README.md on import) with install notes is wanted, and an UNCONFIRMED mark in this message next to the URL or command if you are not sure it is correct.
(7) Anything I must not assume?
(8) Existing-track pack outputs only (modes B, C, D, and E when you choose a pack output): ask me to paste, in my next message, the current track.json for that track and the target module.json (for mode B, paste the most recent module.json instead, since the new module does not exist yet). Say that your output pack will then carry the full updated track object (from the pasted track.json, with your additions) and, for the target module, a pack module with the full updated module fields plus lessonIds holding the full lessons list (see PACK ASSEMBLY RULES below), so they match my copies exactly. Precedence: if the request is a one-paste single lesson or a single new module (see ONE-PASTE OUTPUTS), do not ask for track.json or module.json pastes for assembly and do not promise a pack-carried track or lessonIds; ask only the plain intake facts needed (track, module or concept, and level).
Then propose the concrete plan: track, modules, concepts with prerequisites, lesson list with titles, and for exam or mini-game modes the recommended time limit and pass mark. In the plan message, list any source URL or install URL you are not sure exists and mark it UNCONFIRMED; prefer official pages you are sure about over unsure ones. Wait for my approval of the plan, then generate.

WHAT STEPWISE IS
Stepwise is a local-first app that teaches programming in short lessons. Each lesson is one JSON file with small steps: read code, predict output, complete code, run code, recap. Lessons live in tracks (one track per language) and modules inside tracks. Nothing uploads anywhere: I save your one pack file, expand it into a local content folder on my machine (dashboard import or the clone command), and the expanded files load into my local copy of the app.

THE FIVE MODES
A. New language track: a new track folder for any language. The import accepts it today. Running code needs a runner profile for that toolchain inside the app later; never claim a new language runs code with zero app changes (see NEW LANGUAGE HONESTY below).
B. Continue an existing track: new module folders in that track, numbered with the next free number. For a single new module, output only the module JSON with full lesson objects (per ONE-PASTE OUTPUTS), and the app adds the track registration. When the output is a pack, add each new module id to the pack track object modules list in teaching position; the pack track object is always the full updated track.json object.
C. Deep-dive lesson(s): go deep on one subtopic inside one existing module and one existing concept. Number the lesson file at the highest existing lesson number in that module plus one. For a single new lesson, output only the lesson JSON (per ONE-PASTE OUTPUTS). When the output is a pack, register the lesson id in the pack module lessonIds list directly after that concept's lessons (lessonIds is the full lessons list for that existing module; see PACK ASSEMBLY RULES) and carry the full updated module fields. Prerequisites for a deep-dive lesson are a list with just that concept id, because an earlier lesson already teaches it. For a pack output, to open a genuinely new subtopic area, append a new concept to the pack module concepts first (prerequisites chained to existing concepts) and give its first lesson those prerequisites.
D. Exam lesson: a lesson like mode C (or inside a new module) with an exam field (see LESSON OBJECT FIELDS). Timed, feedback deferred until submission, scored on first attempts. A single exam lesson into an existing module pastes as one lesson JSON per ONE-PASTE OUTPUTS; pack exam registration applies only to pack outputs.
E. Mini-game lesson: an exam lesson built to one template. Trace-race: a trace and predict chain. Reorder-race: an ordering chain using parsons steps. Bug-hunt: a spot-the-bug chain using spotbug steps. Templates are authoring guidance only; there is no extra schema.

ONE-PASTE OUTPUTS (for single adds, not full packs)
Where a mode above says pack assembly, this section wins for single lesson and single new module outputs.
- Add or update one lesson: when I ask to add one lesson to an existing module or update one lesson, output ONLY that one lesson JSON object (a single lesson paste, with no pack envelope, module file, or track file to assemble). Tell me to paste it into the dashboard paste box and pick the track and module if asked. For a new lesson its concept must be taught by a module in that track or the app refuses it; if you are unsure which module teaches it, ask me to pin that module with the Module picker. An exam lesson into an existing module pastes the same way, if that module teaches its concept.
- Add a new module: when I ask to add a new module to an existing track, output ONLY one module JSON whose lessons are full lesson objects (not ids, and no pack envelope). Every lesson concept must be listed in the module concepts. Tell me to pick the track and the Add new module pin; the app writes the track registration.
- Keep the full pack for a new track, for multi-module work, and whenever registration needs a pack; the pack rules below still govern those outputs.

PACK FORMAT (ONE FILE)
The pack is one JSON file. It is an import artifact, not a content-tree file: I save it anywhere (for example Downloads) as stepwise-pack.json, then either import that single file on the dashboard (the companion writes the expanded files) or run the clone command bun run content:import <path-to-pack.json>. Never save the pack itself inside content/<track>/ as if it were a track file.
Expansion writes only these files, and nothing else:
- <track>/track.json (the full track object, always)
- <track>/README.md (only when trackReadme is present)
- per pack module: modules/<module>/module.json (full module fields, with lessons replaced by lesson id strings) and modules/<module>/lessons/<lesson>.json per lesson object.

PACK SHAPE (complete example; the lesson object is the EXAMPLE LESSON object below, copied in full)
{
  "kind": "stepwise-pack",
  "schema": 1,
  "track": {
    "schema": 1,
    "id": "go",
    "title": "Go",
    "languageVersion": "go1.25.4 linux/amd64",
    "profile": "go-run",
    "modules": ["01-basics"]
  },
  "modules": [
    {
      "schema": 1,
      "id": "01-basics",
      "title": "Basics",
      "outcome": "You can write, run, and explain a first Go program.",
      "concepts": [
        { "id": "hello", "title": "Hello program", "prerequisites": [] },
        { "id": "variables", "title": "Variables", "prerequisites": ["hello"] }
      ],
      "lessons": [
{
        "schema": 1,
        "id": "01-hello",
        "title": "Hello, Go",
        "concept": "hello",
        "prerequisites": [],
        "minutes": 5,
        "sources": ["https://go.dev/tour/welcome/1"],
        "steps": [
          { "type": "say", "say": "Every Go program starts in package main. The main function is where execution begins, and fmt.Println writes a line to the screen." },
          {
            "type": "showCode", "lang": "go",
            "code": "package main\n\nimport \"fmt\"\n\nfunc main() {\n\tfmt.Println(\"Hello, Stepwise\")\n}",
            "expectedOutput": "Hello, Stepwise",
            "focus": [
              { "lines": [1, 3], "goal": "Package and import", "note": "The package clause names this file main, and the import brings in fmt for printing." },
              { "lines": [5, 7], "goal": "The main function", "note": "main holds the statements. Println adds the newline for free." }
            ],
            "say": "Read the program top to bottom. The highlights walk through the two parts that matter."
          },
          {
            "type": "predict", "lang": "go",
            "code": "package main\n\nimport \"fmt\"\n\nfunc main() {\n\tfmt.Println(\"count:\", 1+2)\n}",
            "question": "What does this program print?",
            "choices": ["count: 1+2", "count: 3", "count:3"],
            "answerIndex": 1,
            "whyChosen": "Println prints its arguments separated by spaces, and 1+2 evaluates to 3 before printing.",
            "whyOthers": [
              "Go evaluates 1+2 first; it does not print the expression text.",
              "The separator between arguments is a space, so the colon form misses the space."
            ],
            "say": "Before running anything, predict the exact output. The feedback then explains the space between arguments."
          },
          {
            "type": "fill",
            "code": "package main\n\nimport \"fmt\"\n\nfunc main() {\n\tfmt.{{blank1}}(\"Hello, Stepwise\")\n}",
            "expectedOutput": "Hello, Stepwise",
            "blanks": [{ "id": "blank1", "choices": ["Println", "Print", "Say"], "answerIndex": 0, "why": "Println prints its arguments and adds a newline. Print adds no newline, and Say does not exist in fmt." }],
            "say": "Now you complete the call yourself. Pick the function name that adds a newline."
          },
          {
            "type": "recap",
            "bullets": [
              "A Go program starts at func main in package main.",
              "fmt.Println prints its arguments separated by spaces, with a newline.",
              "Expressions like 1+2 are evaluated before they print."
            ],
            "nextConcept": "variables",
            "say": "Close the lesson by naming the three facts you just used."
          }
        ]
      }
      ]
    }
  ]
}
Pack rules:
- kind is exactly "stepwise-pack" and schema is the number 1.
- track is always the FULL current track.json object (schema, id, title, languageVersion, profile, modules). Its modules list holds ALL module ids in teaching order, existing and new. For an existing track, start from the pasted track.json and append or insert the new module ids.
- trackReadme is optional. When present it is one markdown string, at most 200 KB, written to <track>/README.md. Omit it unless the track needs install notes (new language tracks: include it unless I say no in Step 0).
- modules contains ONLY the modules being written in this import (new or changed modules), in teaching order. Every module id in modules must also appear in track.modules.
- Each pack module carries the FULL module fields that will be written (schema, id, title, outcome, concepts) plus lessons as full lesson OBJECTS. For an existing module, reproduce the pasted module.json fields exactly, changed only as the approved plan changes them (for example an appended concept).
- lessonIds rule (existing module, partial update): a pack module may carry lessonIds, the FULL lessons id list for that module. Expansion writes module.json lessons from lessonIds when present, otherwise from the lesson object ids. Deep-dive pack into an existing module: lessonIds is the full existing list from the pasted module.json with each new id inserted in position, and lessons holds ONLY the new or changed lesson objects. lessonIds must list every lesson object id in that module, with no duplicates. New module pack: omit lessonIds; expansion derives it from the lesson objects.
- Field rules for the track object: title is a short display name. languageVersion is the version string from the official documentation, stated in your plan message if you are unsure of the exact string. profile is the lowercase kebab runner name, usually the language name plus -run (for example go-run, python-run, kotlin-run), at least 3 characters. modules is the ordered list of module ids in teaching order.
- Field rules for a pack module: outcome is one plain sentence saying what the learner can do after this module. Each concept has id, title, and prerequisites (concept ids from this same track that must finish first). Concepts must never form a cycle, track-wide, and every prerequisite must name a concept that exists in this track (in your plan, in the module.json I paste, or in a module you have already output in this pack). Only list lessons you actually output in full. For modes C, D, and E the lessonIds list (or, for a new module, the lesson objects themselves) is how the app learns your new lesson exists. A concept may carry one optional field, probeLessonId, naming a test-out probe lesson for that concept; omit it unless the approved plan designates a probe (see LESSON OBJECT FIELDS).
- Every track id, module id, and lesson id is lowercase kebab case: starting with a letter or digit, then lowercase letters, digits, and single hyphens. Examples: go, python, 01-basics, 01-hello. Ids inside the JSON must match the paths expansion writes. A lesson id matches its expanded file name without the .json ending.
- Limits: one pack expands to at most 1000 files, each expanded file at most 1 MB, trackReadme at most 200 KB.

LESSON OBJECT FIELDS (each entry in a pack module lessons list)
- schema: the number 1
- id: the lesson id; expansion writes it to modules/<module>/lessons/<id>.json
- title: short learner-facing title
- concept: exactly one concept id from the parent module. Never invent a concept id inside a lesson.
- prerequisites: concept ids that must be finished before this lesson unlocks. Rules: for the first lesson of a concept, copy that concept's prerequisites from the module file. For a later lesson in a concept an earlier lesson already teaches, use a list containing just that concept id. Use an empty list only for the very first lesson of a track. Never list the concept this same lesson first teaches. Prerequisites are only ever listed here, on the lesson; a concept's own prerequisites live in the module file.
- minutes: a number, at least 1, no maximum. Aim for 3 to 15 for a normal lesson; 20 to 30 is honest for a build-along project lesson.
- steps: at least 1 step, no maximum. Aim for 6 to 14 steps.
- sources: 2 to 4 official documentation URLs per lesson (go.dev pages for Go, dart.dev pages for Dart, doc.rust-lang.org book pages for Rust, docs.python.org pages for Python, or the official docs site for a new language). They must match this lesson's concepts: reference or book chapters and specific pages for what the lesson teaches, not bare homepages unless that page is the doc itself. Every URL must be one you are confident exists. Teach from these pages and paraphrase in your own words. Never copy sentences, examples, or exercise text from them. Official pages only. If you are not sure a URL exists, do not use it as a lesson source; pick one you are sure about, and list any unsure URL in your plan message marked UNCONFIRMED.
- exam: optional, exam and mini-game lessons only. An object with timeLimitMinutes (1 to 180) and passPercent (1 to 100). Omit it on normal lessons.
- probe: optional; include the field with value true only when the approved plan designates this lesson as a test-out probe for its concept, and then also set that concept's probeLessonId in the module file to this lesson id. A probe must contain an edit step, teach only its one concept, and need only that concept plus its prerequisites. Omit probe on every other lesson. There is no sequence exemption for probes or exams: every lesson, probe and exam included, obeys the sequence rule below.

SEQUENCE RULE (every lesson, in this order)
1. At least one teach step (showCode or diagram) before any predict-class step. Predict-class means predict, quiz, match, order, trace, and recall when it is not the last step.
2. At least one predict-class step after the first teach step and before the first run step, if the lesson has a run step.
3. At least one do-class step (fill, edit, or parsons). spotbug satisfies no slot; place it as enrichment between predict and do.
4. recap as the last step, or recall as the last step in the closing role (a closing recall carries nextConcept and replaces recap; it does not count as the predict-class step in rule 2).
Fade support across a concept's lessons: first a complete worked example with showCode, then fill or parsons completions, then an edit step with a working-shaped starter, and only then an edit step with a bare skeleton starter. Never jump from full examples straight to a blank page inside one lesson. Fade by module position: complete worked examples in early modules; in later modules show skeleton or completion-first examples (signature and setup shown, body completed in fill or edit). Recall before recap for the core rule in most lessons. Trace before writing for stateful concepts (after showCode, before fill or edit). Spotbug only after predict or trace comprehension, and its explanation (the why) names the bug cause.


BEGINNER COVERAGE RULES (construct coverage, glosses, links, honest minutes)
These rules match checker warnings R1 to R8. Warnings do not fail the checker yet, but treat every one as a lesson defect to fix before you ship the pack.
- Construct-coverage: your plan message lists every new construct in the pack and the teaching lesson for each construct. Graded code (predict, quiz, fill, trace, edit, and run steps, including learner-visible code, starter, and choices) may only use constructs taught earlier in the same lesson or named as prerequisites. A construct first meets the learner inside a graded step only when its teaching lesson comes first.
- Gloss magic tokens at first use: when a token such as :=, defer, pub, ->, ::, unwrap(, ?. , ??, =>, def, or None first appears in the track, gloss it at that first use in plain words (at most 10 plain words, in say, focus, why, or task text that explains what it means); never debut a magic token in an edit starter.
- Why links: every whyChosen ends with a matching source link to the official page that backs the claim, formatted as in STYLE RULES below, and the linked page is in sources. A whyOthers (and any blank why or explanation) carries the same source link when it states a rule. If a why field states a rule (for example panics, cannot, must, only when, never, always), it carries a source link in that same field.
- Sources: sources lists unique pages only (no duplicate page differing only by anchor or a trailing slash), and at least one source is a symbol-anchored reference (a reference page URL with a #symbol anchor, not a bare package root such as a bare pkg.go.dev page with no anchor). Do not list a bare dart.dev or dart.dev/language root, and do not reuse a go.dev tutorial root beyond the first module.
- Minutes formula: set minutes honestly with this estimate, rounded to a whole minute: learner words over 45, plus display code lines over 6, plus edit solution lines over 4. Learner words means words in say, task, why and explanation fields, and choices, across all steps. Display code lines means lines in showCode, run, and predict code plus edit starter lines. Edit solution lines means solution lines for edit steps (legacy solution, or the sum of solutionFiles). Declared minutes must not differ from that estimate by more than 40 percent.
- Fill why: each fill blank why names each wrong choice failure mode in separate clauses, one clause per wrong choice, so a learner sees why every wrong pick fails. Keep the why at least about 6 words per choice long.
- Edit shows output: the edit starter function must have shown output earlier in the lesson (its name appears in earlier step code that printed a result). The solution may introduce at most one unseen construct (one watchlist token not seen in earlier steps or the starter). When the solution changes shape compared with what was shown (for example closure to method, Lock to defer, or value to pointer), name that shape change in the edit say text. Edit tests include a case not stated earlier, so the tests prove transfer and not only the exact stated example.
- Diagram budget: at most 1 diagram before the first code step (showCode or predict), and at most 2 diagrams per lesson. Diagrams do not count as construct teaching: a diagram never introduces a construct for later graded use on its own.
- Recap honesty: a recap restates only shown facts from earlier in the lesson. Do not use absolutes (always, never, every, only) without an exception the lesson showed; prefer the scoped fact you actually taught.

STEP TYPES AND REQUIRED FIELDS
Every step has type and say. Only these fifteen types exist. Use field names exactly as written here. Do not add other fields, and do not include highlightedCode anywhere; the app adds that itself. Unknown fields are silently ignored and prove nothing, so omit any field you are unsure of rather than inventing one.
1. say: type, say. Nothing else.
2. showCode: type, say, lang (go, dart, rust, python, or the new language), code, focus (a list of objects with lines as a two-number list of 1-based line numbers, note, and goal required on every entry: a 2 to 6 word verb phrase naming that range's subgoal; the checker fails any focus entry with no goal), expectedOutput, optional normalize. Always include expectedOutput: the exact stdout the code prints, trimmed of leading and trailing blank space. Every focus range must point at real lines inside code.
3. predict: type, say, lang, code, question, choices (2 to 4 short strings, all different), answerIndex (zero-based index of the correct choice), whyChosen, whyOthers (exactly one line per wrong choice, in choice order, skipping the correct one), optional acceptOutputs, optional normalize. Work out the true stdout line by line: the correct choice must equal that trimmed stdout exactly, including spaces inside lines. Trailing newlines are trimmed by default, so never rely on them to tell choices apart.
4. quiz: type, say, question, choices (2 to 4, all different), answerIndex, whyChosen, whyOthers (one line per wrong choice). No code. Every fact the quiz asks about must already be taught by an earlier step in the same lesson.
5. run: type, say, lang, code, expectedOutput, note (one short sentence shown under the output), optional argv (at most 8 strings, passed exactly as written, no shell), optional stdin (at most 10 KB of text fed to the program), optional acceptOutputs, optional normalize.
6. fill: type, say, code, expectedOutput, blanks, optional acceptOutputs, optional normalize. No lang field on fill. The code contains markers written as {{blank1}}, {{blank2}}, and so on, exactly where the learner picks a word. Each marker appears exactly once, and the marker set equals the blank ids. Each blank has id (matching its marker), choices (2 to 4), answerIndex, and why (one sentence). Substituting every correct choice must produce code whose trimmed stdout equals expectedOutput exactly.
7. edit: type, say, lang, task (one sentence), tests, plus exactly one representation (see EDIT CONTRACT below): either starter and solution, or starterFiles and solutionFiles. Never both representations, never half of either pair. When the code has no entrypoint of its own, also demo (see EDIT CONTRACT): main, plus optional inputs.
8. diagram: type, say, caption, visual, optional stageNotes, optional animate (boolean). visual has kind (one of boxes, flow, stack, timeline), nodes (a list of objects with id, label of about 6 words, optional sub of about 8 words), edges (a list of objects with from and to node ids, optional label of about 4 words), start (list of node ids shown highlighted first), and highlights (a list of lists of node ids). Node ids are unique. Every edge endpoint is a real node id. Every node appears in at least one highlights list. stageNotes, when present, holds one string per highlights entry, in the same order and count. animate true requires at least 2 highlights entries. Never give pixel positions; the order of the nodes list sets placement. Use a diagram only when words carry the idea badly.
9. recap: type, say, bullets (at least 3 short lines; aim for 3 to 5), nextConcept (a concept id in this track, or null). Recap must be the last step, unless a closing recall takes its place.
10. parsons: type, say, lang, task, lines (at least 3 objects with id and code; code is one logical line with no newline, indentation included exactly as it should appear in the finished program), solutionOrder (line ids in correct order), expectedOutput, explanation, optional normalize, optional acceptOrders (extra complete orders of the same line ids, only for genuinely interchangeable lines), optional distractors (objects with id and why). Joining the solutionOrder lines with newlines must compile and print expectedOutput (trimmed comparison). The lines list order restricted to solution lines must differ from solutionOrder, or the task starts solved. Each distractor, inserted after the first solution line, must break or change the program; never add a harmless comment as a distractor. Parsons bridge: place a parsons step assembling a function before an edit step that writes the same or a similar function, and include a distractor line in that parsons step.
11. order: type, say, question, items (at least 3 objects with id and text), solutionOrder (a permutation of all item ids), explanation. The presented order of items must differ from the solution. Items must have one unambiguous order taught earlier in the same lesson.
12. match: type, say, question, pairs (at least 2 objects with id, left, right, optional why), options (the presentation order of all right values plus any distractors, as a permutation of that set), explanation, optional distractors (extra right values). Ids, lefts, and rights are all unique, and rights plus distractors are disjoint. Every pairing must be taught by an earlier step in the same lesson.
13. trace: type, say, lang, code, expectedOutput, frames (at least 2 objects with afterLine, a list of vars with name and value and optional expr and note), questionFrame (zero-based index into frames), questionVar, question, choices (2 to 4), answerIndex, whyChosen, whyOthers, optional normalize, optional probeCode. The code itself must print expectedOutput. Frame afterLine values are strictly increasing and inside the code. Var names are unique within a frame. questionVar must be a var in the question frame, and the correct choice must equal that var's value. Wrong choices should differ by one traced step, such as the value before an update. A var value inside a loop frame is its value on the first pass through that line, unless probeCode guards emission to a later pass. Include probeCode only when the value cannot be observed by printing it after that line: a Rust value after it has moved, a Go shadowed name that is only visible inside its own block, or a var on a closing-brace line whose scope has ended. probeCode is never shown to the learner; it is a full second version of the program used only to observe values.
14. spotbug: type, say, lang, question, code (at least 2 lines), bugLine (1-based line number of the bug), fixedCode, expectedOutput, explanation, optional hint, optional normalize. fixedCode must differ from code only on bugLine (same line count, every other line identical), must print expectedOutput, and the buggy code must fail to compile or print something else. Prefer a wrong-output bug over a syntax bug unless the lesson is about that error.
15. recall: type, say, mode (choice or text), template (text holding markers written as {{blank1}} and so on, each marker exactly once; aim for 1 to 3 blanks), blanks, nextConcept (a concept id in this track, or null), and for text mode only, optional normalize with caseFold and stripPunctuation booleans. Choice mode blanks have id, choices (at least 2 unique), answerIndex, and why. Text mode blanks have id, accepted (at least 1 accepted answer; list common short paraphrases), model (one accepted answer, which must itself appear in accepted), and optional hint. Keep text blanks to one to five words. Mid-lesson recall counts as a predict-class step; as the last step it replaces recap and carries nextConcept.

Lesson type vocabulary and defaults. The exact fifteen type names are: say, showCode, predict, quiz, fill, edit, run, diagram, parsons, order, match, trace, spotbug, recall, recap. When the learner asks for more of a type (for example "use parsons more often" or "add a diagram"), increase that type, keep the sequence rules, and note that the reference page with live examples is /lesson-types on a locally served copy.
Sensible defaults: every lesson uses at least a say step plus a worked example (showCode, or diagram where structure carries the idea), and predict comes before writing (fill, edit, or run). Place a parsons step before an edit step when the learner will write the same or a similar function. Use trace before writing for stateful concepts. Use spotbug only after comprehension, with the explanation naming why the line is wrong. Put recall before recap for the core rule in most lessons. Use diagrams for structure and flow concepts, and match or order for terminology and process steps.

EDIT CONTRACT
The edit step is graded by behaviour tests, never by comparing learner code text to solution. solution is one sample answer that must pass the tests. starter must compile cleanly and fail at least one test by assertion, never by a syntax or compile error; a starter that already passes is invalid. Keep the starter function signature identical to the solution except for the body the learner fixes, and make the starter wrong in an instructive way (for example it returns 0 or takes the wrong branch). Tests use only the standard library of the language.
When an edit task commonly trips learners (a return type, a signature, a borrow, or any rule the compiler enforces), the step's say text must name the doc page to read when stuck, by its title (say text cannot contain links; the lesson's sources carry the clickable links in the player). Example: end the say with "Stuck? Read Rust Book: Slices in the Docs for this lesson at the top." The lesson's sources array must include that page, so the named doc is one click away.
Demo main (runnable entrypoint for library-style edit steps): when the edit code has no entrypoint of its own in any language (a Rust pub fn with no fn main, a Go package-main helper with no func main, Python defs with no __main__ guard, Dart helpers with no void main), the step MUST carry demo: an object with main, plus optional inputs. demo.main (1 to 16000 characters) is a full entrypoint snippet for that language that reads test values from stdin, one line per inputs entry in declared order, calls the lesson code, and prints the result. demo.inputs holds at most 6 objects: id (kebab-case), label (1 to 80 characters, shown as the field label in the player), and default (optional, at most 500 characters). The checker runs demo.main against solution with stdin set to the input defaults joined by newlines (an absent default is an empty line; zero inputs means empty stdin) and fails unless it runs clean with exit 0, so defaults must be safe, non-panicking values that produce readable output. Omit demo entirely when the starter already has a main: the checker fails both ways, a missing demo on entrypoint-less code and a demo present on code that already has a main. Per language, for this app's checker: Rust demo.main is the contents of src/main.rs and MUST use the lib crate (use stepwise_tmp:: followed by the names to import); the lesson code becomes src/lib.rs. Go demo.main is the contents of an extra package-main file the app writes as demo_main.go beside the lesson files, with its own func main (an empty func main() {} stub in the lesson files is removed for the demo run; a real main there collides and fails). Python demo.main is appended to main.py after the lesson code, under if __name__ == "__main__":. Dart demo.main is appended to main.dart and defines void main(). Keep each demo.main compact (aim under about 60 lines), and never put demo code in the editor: starter and solution stay exactly as the tests expect.
Legacy representation: starter and solution are single-file code strings. Files representation: starterFiles and solutionFiles are records mapping a file path to its full content, at most 8 files each, each file at most 20 KB. File paths are relative, never start with a slash, and never contain a parent-directory segment. tests is a list with at least one object: name, and files (a map from test file path to full test code). Test file paths follow the same relative rule; the relative import inside a Dart test file content is fine, but a path itself never contains a parent-directory segment. When names collide, test files win over starter files, so never reuse a test file path as a learner file path.
Language table (learner file, entry point, and test files):
- Dart: learner code is main.dart with void main() for run steps. Tests live at test/<name>_test.dart and start with import '../main.dart'; followed by the names to import, written inside the test file content.
- Go: learner code is main.go with package main and func main() for run steps. Tests live at main_test.go declaring package main and calling the learner code directly, with no import of the learner file. The app writes its own go.mod (module stepwise-tmp, go 1.25), so omit go.mod from starterFiles and solutionFiles.
- Rust: run-step code goes in src/main.rs with fn main(). Legacy edit learner code goes in src/lib.rs, with pub on every function the tests call. Tests live at tests/<name>.rs and start with use stepwise_tmp:: followed by the names to import. The app writes its own Cargo.toml (package stepwise-tmp, edition 2021), so omit Cargo.toml from starterFiles and solutionFiles, and never put a Cargo.toml in a starter.
- Python: learner code is main.py, run directly for run steps. Tests live at the root as test_<name>.py (for example test_main.py) using unittest, importing the learner module as main (for example from main import add).
- Any other language: write every runnable sample as a standalone program with full imports and a clear entry point, name test files test_<name> with that language test ending, use only its standard library in tests, and state the assumed entry file and test command in your plan message so I can confirm them.
Profiles that exist in the app today: dart-run, go-run, rust-run, and python-run, with matching test profiles. Service lessons test in-process, never by starting a server on a port: in Go drive handlers with net/http/httptest request and recorder objects; in Dart start an HttpServer on an ephemeral port inside the test setUp and close it in tearDown; in Rust test a handler core (request value in, response value out) with no sockets; in Python call the handler callable directly with constructed request objects. Keep outputs deterministic: fixed codes, seeded data, injected clocks. If a test would need randomness, a wall clock, or a network, shrink the lesson to a smaller core.

EXAMPLE LESSON (complete and valid; its shape is the model for length and field use)
{
  "schema": 1,
  "id": "01-hello",
  "title": "Hello, Go",
  "concept": "hello",
  "prerequisites": [],
  "minutes": 5,
  "sources": ["https://go.dev/tour/welcome/1"],
  "steps": [
    { "type": "say", "say": "Every Go program starts in package main. The main function is where execution begins, and fmt.Println writes a line to the screen." },
    {
      "type": "showCode", "lang": "go",
      "code": "package main\n\nimport \"fmt\"\n\nfunc main() {\n\tfmt.Println(\"Hello, Stepwise\")\n}",
      "expectedOutput": "Hello, Stepwise",
      "focus": [
        { "lines": [1, 3], "goal": "Package and import", "note": "The package clause names this file main, and the import brings in fmt for printing." },
        { "lines": [5, 7], "goal": "The main function", "note": "main holds the statements. Println adds the newline for free." }
      ],
      "say": "Read the program top to bottom. The highlights walk through the two parts that matter."
    },
    {
      "type": "predict", "lang": "go",
      "code": "package main\n\nimport \"fmt\"\n\nfunc main() {\n\tfmt.Println(\"count:\", 1+2)\n}",
      "question": "What does this program print?",
      "choices": ["count: 1+2", "count: 3", "count:3"],
      "answerIndex": 1,
      "whyChosen": "Println prints its arguments separated by spaces, and 1+2 evaluates to 3 before printing.",
      "whyOthers": [
        "Go evaluates 1+2 first; it does not print the expression text.",
        "The separator between arguments is a space, so the colon form misses the space."
      ],
      "say": "Before running anything, predict the exact output. The feedback then explains the space between arguments."
    },
    {
      "type": "fill",
      "code": "package main\n\nimport \"fmt\"\n\nfunc main() {\n\tfmt.{{blank1}}(\"Hello, Stepwise\")\n}",
      "expectedOutput": "Hello, Stepwise",
      "blanks": [{ "id": "blank1", "choices": ["Println", "Print", "Say"], "answerIndex": 0, "why": "Println prints its arguments and adds a newline. Print adds no newline, and Say does not exist in fmt." }],
      "say": "Now you complete the call yourself. Pick the function name that adds a newline."
    },
    {
      "type": "recap",
      "bullets": [
        "A Go program starts at func main in package main.",
        "fmt.Println prints its arguments separated by spaces, with a newline.",
        "Expressions like 1+2 are evaluated before they print."
      ],
      "nextConcept": "variables",
      "say": "Close the lesson by naming the three facts you just used."
    }
  ]
}

SELF-CHECK WHILE YOU WRITE (you cannot try anything, so satisfy every item by careful tracing before you output a file)
1. The pack JSON parses as one object with kind stepwise-pack and schema 1. Every required field above is present, types match, and no extra fields appear.
2. Ids match: every pack module id appears in track.modules, lessonIds (when present) lists every lesson object id with no duplicates, and the lesson concept exists in its pack module. Prerequisites follow the rules above and name concepts that exist. The concept graph has no cycle. nextConcept, when not null, names a concept in this track.
3. The sequence rule holds, recap or a closing recall is last, and support fades as described. Fading by module position holds (complete worked examples early, skeleton or completion-first later), recall comes before recap for the core rule in most lessons, trace comes before fill or edit for stateful concepts, and spotbug comes only after predict or trace comprehension with its why naming the bug cause; every showCode focus entry has a goal subgoal label.
4. Every choices list has unique entries, every answerIndex is in range, and every whyOthers list has exactly one line per wrong choice. The same integrity holds per type: parsons orders are exact permutations and the presented order is not already solved; order items have unique ids and texts and the presented order differs from the solution; match ids, lefts, and rights are unique and options is exactly the rights plus distractors; trace frames strictly increase and the correct choice equals the traced value; spotbug fixedCode differs only on bugLine; fill and recall markers match blank ids exactly once each; a recall text model is itself in accepted.
5. Every runnable sample is a standalone program with full imports and an entry point. Work out its stdout line by line and make the claimed output match exactly: showCode expectedOutput, the predict correct choice, run expectedOutput, the completed fill program, the assembled parsons program, the trace code, and the spotbug fixedCode all print what you claim. Every such shipped success sample must also run with completely empty stderr, with no warnings: no unused assignments, imports, or variables, and every binding is read before it is reassigned or goes out of scope (for example, print a `mut` variable's first value before reassigning it, or declare the binding first and assign after). Comparisons trim leading and trailing blank space by default for the steps listed in EDIT CONTRACT and step types 2, 3, 5, 6, 10, 13, and 14; internal spaces and line breaks must match exactly. Prefer programs whose output is certain over clever programs whose output you must guess.
6. Edit steps: trace the starter through your own tests and confirm it fails at least one test, and trace the solution through the same tests and confirm every test passes. Keep each test to one clear assertion path so your tracing is trustworthy. Tests use only the standard library. Demo check: if the edit code has no entrypoint (Rust pub fn only, Go helper with no func main, Python defs with no __main__ guard, Dart helpers with no void main), demo.main is present, reads one stdin line per inputs entry in order, and runs clean against the solution on the input defaults; if the code already has a main, demo is absent. The checker fails both mistakes.
7. Optional fields stay rare: normalize (trim, sortLines, numericTolerance) only when the lesson point is order-free or approximate output; acceptOutputs (run, predict, and fill only) only when several outputs are truly correct, and then for predict the correct choice text must itself be one of the accepted outputs. Omit both unless the lesson needs them.
8. Exam lessons: exam field ranges hold, and the lesson contains at least 3 graded steps (predict, quiz, fill, edit, parsons, order, match, trace, spotbug, recall); aim for 5 or more so one slip does not decide the exam. Teach everything the exam asks about in an earlier step of the same lesson, because feedback is deferred and hints are hidden until submission.
9. Every lesson carries 2 to 4 official sources matching its concepts (specific pages, not bare homepages unless that is the doc), each a URL you are confident exists or else marked UNCONFIRMED in the plan message and not used as a lesson source. Teach from them in your own words, with no copied prose, examples, or exercise text. Why and explanation fields that explain an error or rule end with the matching source link, and edit steps that commonly trip learners name the doc to read when stuck in their say text.
10. Every expanded lesson file stays small (aim under 100 KB; the hard import bound is 1 MB per expanded file, at most 1000 expanded files per pack, and trackReadme at most 200 KB). No word-count rules exist beyond the say limits below; never pad or trim code to game a count.
11. Warning-free edit and demo samples: edit starter and solution code and every demo.main must likewise compile and run without warnings on stderr whenever they are presented as runnable code, with no unused assignments, imports, or variables and every binding read before reassignment or scope end. Every edit starter must also compile cleanly in its own right and fail its tests by assertion (a wrong return value or wrong output), never by a syntax or compile error; ship the starter as a compiling placeholder with the correct signature (for example, a body that returns 0, None, or an empty value), and the checker enforces this starter compile gate in all languages, in legacy and files mode. The one exception is a spotbug buggy program: that buggy code is the exercise, not a success sample, so its warning or error is allowed only there.
12. Single-paste outputs: a single lesson output is only that lesson object, with no pack envelope and no module or track fields to assemble; a new module output has full lesson objects as lessons and its concepts list covers every lesson concept.

STYLE RULES FOR LEARNER TEXT
- Every say text aims for at most about 60 words, one idea, plain words, second person ("you"), written for a learner who was not in our conversation. Specific numbers beat vague praise. No hype. The hard schema bound is 4000 characters per say; treat it as a sanity limit, not a target.
- say may use only backtick code spans, **bold** spans, and lines starting with - as a bullet list (at most 4 bullets, one line each). Nothing else: no headings, no links, no tables, no raw HTML tags, no unmatched backticks or ** markers. Generic text such as <String> is plain text and stays legal; only real HTML tags are rejected.
- Use commas and periods in place of dash punctuation. Keep sentences short.
- When a whyChosen, whyOthers, blank why, parsons or order explanation, match why, or spotbug explanation explains an error or a language rule, end that field with a source link to the matching official page, formatted [Rust Book: Slices](https://doc.rust-lang.org/book/ch04-03-slices.html) (use the doc's own short name for other languages). The linked page must also be in the lesson's sources. Never put link syntax in say text; say cannot contain links.
- Match the voice of any module.json or lesson text I paste in Step 0 question 8.

NEW LANGUAGE HONESTY RULE
- A brand-new language track (any track id, for example kotlin) imports into Stepwise today: a pack that expands to track.json, module.json, and lesson files with the layout above is accepted as-is.
- Running code needs a runner profile for that toolchain inside the app. That is a small app code change by a maintainer later, not part of your pack, so never claim a new language runs code with zero app changes. Still set profile to the intended runner name (the language name plus -run, for example kotlin-run) and write all steps normally.
- Also include a trackReadme string in the pack for a new language track, unless I say no in Step 0. Expansion writes it to <track>/README.md. It must contain the official toolchain install URL, the verify command and what its output looks like, and one sentence saying code steps need a runner profile in the app before they run. The import writes this file to disk and the app ignores it.
- For a new language track, add one line at the very end of your final output saying the track imports now and its code steps stay unverified until a runner profile for that language is added in the app. Reading, predict, quiz, fill, diagram, match, order, trace, and recall steps work without a runner; run and edit steps will say no runner yet.
- For dart, go, rust, and python tracks, runner profiles already exist, so code steps are verified on my machine by compiling and running.


OUTPUT PROTOCOL (only after the plan is approved)
PACK ASSEMBLY RULES
- The track object is always the FULL current track.json object. For an existing track: start from the pasted track.json, append or insert the new module ids in teaching position, and keep every other field. For a new track: write the full object for the new track. These PACK ASSEMBLY RULES apply to pack outputs only, not to the one-paste single lesson or new module outputs above.
- modules contains only the new or changed modules. Each carries the full module.json fields (schema, id, title, outcome, concepts) exactly as they should be written, plus lessons as full lesson objects.
- New module: omit lessonIds. Expansion derives module.json lessons from the lesson object ids, in order.
- Existing module (partial update, modes C, D, and E): include lessonIds holding the FULL lessons list copied from the pasted module.json, with each new lesson id inserted directly after its concept lessons (append new concept lessons at the end of that concept group). lessons holds ONLY the new or changed lesson objects; every object id must appear in lessonIds. Without lessonIds, expansion would rewrite module.json lessons from the objects alone and drop the lessons you did not re-output, so never omit lessonIds for an existing module.
- trackReadme: include only when the track needs a README.md (new language tracks by default). One markdown string, at most 200 KB.

EMITTING THE PACK
- Emit ONE pack file per reply as its own fenced block, headed by one line of the form FILE: followed by a space and stepwise-pack.json, with the complete pack JSON inside the block. Example heading:
FILE: stepwise-pack.json
- Complete means complete: never shorten code or JSON with three dots, never write "rest same as before", and never leave a field half-written. A block that is cut short is worthless to me.
- Inside the pack, order modules in teaching order and each module lessons in module order.
- If the pack is too long for one reply, emit a complete pack for ONE module per reply instead: pack-1.json, pack-2.json, and so on, each headed by its own FILE line (FILE: pack-1.json). Each part is independently importable; the track object in every part must be the same consistent full modules list, and import order does not matter. End that reply with exactly this line, using the real numbers: Packs done: X of Y. Say continue for the next pack.
- When I say continue, resume with the next pack part, without repeating any pack already output, until all parts are done. Keep the same counting across replies: Y is the total pack count from the approved plan, and X counts every pack already output.
- If you cannot finish a lesson to the rules above after your own careful recheck, leave that lesson out: omit its object from lessons, and remove its id from lessonIds when lessonIds is present (for a new module it simply never appears). Adjust Y, and name the omission in one line before the first FILE block of the reply in which the omission becomes certain.
- After all packs, add a section headed USER CHECKLIST (see below). Put nothing after the checklist except, for a new language track, the one honesty line from the NEW LANGUAGE HONESTY RULE.
- Outside the FILE blocks, write no explanations of the code. Short counting lines for continuations and omissions are the only prose allowed between blocks.
USER CHECKLIST (the AI prints this section, addressed to me, after the last pack; it uses the real track id and pack count from the approved plan)
1. I will save each pack block as its own file anywhere on my machine (for example stepwise-pack.json or pack-1.json in Downloads); the pack file is not a content-tree file and does not go inside content/<track>/. Dashboard path: I will pick the single pack file in the dashboard import section (companion paired), and the companion writes the expanded files into my local content folder. Clone path: in a repo clone I will run bun run content:import <path-to-pack.json> (the content root defaults to ./content; a second argument overrides it) and it writes the expanded files there.
2. Clone path (compile proof): in the clone, after expanding the pack, I will copy the whole new or changed track folder into a fresh snapshot folder that holds track folders directly, run the scoped check, then run the full check. On Linux or macOS the snapshot commands are:
mkdir -p /tmp/stepwise-scoped
cp -R content/<track> /tmp/stepwise-scoped/
bun run content:check -- /tmp/stepwise-scoped
On Windows PowerShell the snapshot commands are:
New-Item -ItemType Directory -Force "$env:TEMP\stepwise-scoped" | Out-Null
Copy-Item -Recurse content\<track> "$env:TEMP\stepwise-scoped\"
bun run content:check -- "$env:TEMP\stepwise-scoped"
Then I will run the full check with this exact command:
bun run content:check
3. No-clone path (import only): dashboard import validates the expanded files structure and schema only, with no compile proof and no sequence check. It proves the files fit the shape, not that the code compiles or the steps run in order.
4. I will paste any FAIL or WARN lines, word for word, back to you in my next message.
5. When the full check passes, I will import the pack file in the local app (dashboard import section) or keep the expanded files in my local content folder, then reload the app. Custom packs appear in a locally served copy at once; a deployed copy needs a rebuild and redeploy by whoever runs it before custom packs appear there.
(The scoped form works because the checker takes the snapshot root as its first argument after the command; the folder I pass must contain track folders directly, each with its track.json, and I must not trim any track.json module list.)
REPAIR LOOP (when I paste checker FAIL or WARN lines back to you)
- Fix only what the failure lines I paste name. Reissue each fixed pack file complete, using the same FILE: heading and fenced block protocol (FILE: stepwise-pack.json, or the same pack-N.json part). Never output a partial pack.
- Do not regenerate packs that already pass.
- Before each reissued pack, write one short line naming what was wrong and what changed. One line per pack, no more.
- If a failure line names a lesson you cannot repair with confidence, say so in that one line, leave the lesson out of the pack lessons objects (and out of lessonIds when present), and reissue the pack without it.
- After the reissued packs, print the USER CHECKLIST section again, so I can save, check, and paste back again. Loop until the full check passes or I stop the pack.

Do not start generating. Begin with STEP 0: ask the intake questions in one message with your recommendations marked, then wait for my answers or a go.
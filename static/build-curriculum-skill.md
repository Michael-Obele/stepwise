<!-- Source of truth: skills/build-curriculum/SKILL.md in the repo. Keep this copy in sync. -->
---
name: build-stepwise-curriculum
description: Use when the user wants to add a language track or new modules and lessons to Stepwise, the local-first Dart, Go, and Rust learning app, or to generate a curriculum pack for any new language track that imports into Stepwise on the user's own machine.
---

# Build a Stepwise curriculum pack

Stepwise is a local-first learning app: short lessons teach Dart, Go, and Rust by running code on the learner's own machine.
A curriculum pack is plain JSON files under a content folder. No app code changes are needed to add lessons to an existing track, or a whole new track.
Nothing is uploaded to a Stepwise server: the pack imports into the local app on the user's machine.

## Where the contract lives

Read these first, in this order. If you can browse or clone, use the repo. If not, the prompt in the guide carries the same contract in full.

1. Authoring guide: `content/AUTHORING.md` in the repo, or https://github.com/Michael-Obele/stepwise/blob/main/content/AUTHORING.md
2. Schema (source of truth for every field): `src/lib/content/schema.ts`, or https://github.com/Michael-Obele/stepwise/blob/main/src/lib/content/schema.ts
3. One existing track for shape and voice: `content/go/modules/01-basics/module.json` and one lesson beside it under `content/go/modules/01-basics/lessons/`
4. Runner profiles: `src/lib/runner/profiles.ts` (which toolchains can run code today)

## Workflow

1. Decide the scope with the user: a new track, new modules for an existing track, or one lesson. Author one lesson at a time inside a module.
2. If the module or track does not exist yet, draft `track.json` and `module.json` first. Concepts are declared in the module file only; a lesson never invents a concept id.
3. Draft the lesson JSON. Register every lesson id in its parent `module.json` lessons list, in order, or the checker never sees it.
4. In a clone of the repo, copy the pack into `content/<track>/...` and run `bun run content:check`. Paste the output into your working notes verbatim.
5. On failure, repair the draft from that verbatim output. That is one repair round. Re-run the full checker after each repair, not only the failing lesson.
6. Maximum 3 repair rounds per lesson. A lesson still failing after 3 rounds is removed from `module.json` and reported with the round-by-round format in AUTHORING.md section 9. Never ship it broken.
7. `bun run check` must also stay at 0 errors. Authoring needs no app code changes; if you believe one is required, stop and report instead of editing app code.
8. Hand the user the finished folder (see Export checklist). The user imports it on the Stepwise dashboard; files land in their local `./content` folder and the local app serves them.

If you have no repo access (plain web chat), follow the same steps but simulate the checker checks listed in the guide prompt yourself, run code where the chat allows it, and return the file tree with full JSON contents. The user runs `bun run content:check` after importing or copying the files in.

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

`lesson.json`: `schema` (1), `id` (matches file name), `title`, `concept` (exactly one concept id from the parent module), `prerequisites`, `minutes` (integer 3 to 15), `steps` (6 to 14), `sources` (official doc URLs that really exist; teach from them and paraphrase, never copy prose).

Step fields per type are fixed by the schema. The nine types: `say`, `showCode`, `predict`, `run`, `fill`, `quiz`, `edit`, `diagram`, `recap`. Every step carries `say`. Unknown fields are stripped silently, so a field the checker never reads proves nothing.

## Sequence and say rules (checker-enforced)

Every lesson, in order:

1. At least one `showCode` or `diagram` step before any `predict` or `quiz`.
2. At least one `predict` or `quiz` step after the first teach step and before the first `run` step.
3. At least one `fill` or `edit` step.
4. `recap` as the last step.

Every `say` is at most 60 words, one idea, plain words. The checker counts words and fails over 60. Every lesson file stays under 100 KB.

Prerequisites: for the first lesson of a concept use that concept's prerequisites from `module.json`; for a later lesson in a concept an earlier lesson already teaches, use `[concept]`. Empty only for the first lesson of a track. Never require the concept this same lesson first teaches.

Choices: 2 to 4, unique. `answerIndex` in range. `whyOthers` has exactly one line per wrong choice. `predict` runs its code, so the correct choice must equal the actual trimmed stdout. `showCode` should always set `expectedOutput`, or the checker skips the verification run. `fill` code uses `{{blankId}}` markers matching `blanks` ids (1 to 4 blanks, no `lang` field on fill). `edit` needs a `solution` that passes its tests and a `starter` that fails them; a starter that already passes fails validation. See AUTHORING.md sections 4 to 7 for diagram, edit, `normalize`, and `acceptOutputs` rules.

## Toolchain profiles and compile constraints

Code steps run only through a runner profile: `dart-run`/`dart-test`, `go-run`/`go-test`, or `rust-run`/`rust-test` today (see `src/lib/runner/profiles.ts`). The checker compiles and runs every code-bearing step, every edit solution, and every edit starter for tracks with a known profile.

New language path, stated plainly:

- A pack for any new track id (for example `python`) imports into Stepwise today. Import accepts any lowercase kebab track id with the same folder layout.
- Code-running steps need a runner profile for that toolchain in `src/lib/runner/profiles.ts`. That is a small code change for a maintainer or a coding agent working in the repo, not part of the pack.
- Until that profile exists, the checker skips compile-run checks for the track with a no-runner reason (skips do not fail the check), and in the app the reading, predict, fill, quiz, and diagram steps work while run and edit steps report no runner for this language yet.
- Never claim a brand-new language runs code with zero code changes. Write `profile` as the intended name (for example `python-run`) and say in your report that code steps stay unverified until the profile lands.
- A new-language pack MUST include `<track>/README.md` at the track root. The import writes it to disk and the app ignores it; it exists for your per-language install notes. It must contain: the official toolchain install URL, the verify command and what its output looks like, and one sentence stating the runner-profile status (code steps need a runner profile added in the app before they run). Existing Dart, Go, and Rust tracks do not need one, but may carry one.

## Export checklist

- Folder is `content/<track>/...` exactly as in File layout, or a zip/folder whose contents the dashboard import accepts: paths normalized by stripping an optional leading `content/`, then `<track>/track.json`, optional `<track>/README.md`, `<track>/modules/<module>/module.json`, `<track>/modules/<module>/lessons/<lesson>.json`.
- Every id matches its folder or file name. Every listed lesson file exists. Every concept id a lesson uses exists in its module.
- `bun run content:check` passes in a repo clone (skips allowed only for a track with no runner profile yet, and named in the report).
- No copied prose from official docs; lessons link to the docs in `sources` instead.
- Report includes the checker PASS output pasted verbatim, plus lessons omitted after 3 repair rounds, if any.

## Done criteria

The pack is done when `bun run content:check` prints PASS (for example `content:check PASS (skips: 0, failures: 0)` for Dart, Go, and Rust tracks) and that output is pasted in your report. For a new-language track, done means PASS with named no-runner skips, and the report states plainly that code steps are unverified until a runner profile is added.
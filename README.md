# Stepwise

Learn Dart, Go, and Rust one click at a time. A starter pack for Python is included.

Stepwise is a personal learning site where lessons are short sequences of visual steps: a worked example with highlighted code, a prediction question, then code you complete or write yourself, checked by real tests. Lessons do not live in pages or a database. Each lesson is one JSON file in `content/`, written by an AI agent following `content/AUTHORING.md`, then proven by a checker that compiles and runs every shipped code sample with the real Dart, Go, Rust, and Python toolchains before the lesson is allowed to exist.

## Current catalog

Counted on 12 Dec 2026 by counting files that match `content/<track>/modules/*/lessons/*.json` for each track. The same total came back from the search index measurement in the Search index section below: 168 entries.

| Track | Lessons | Modules | State |
| --- | --- | --- | --- |
| Dart | 51 | 10 | Complete track, modules 01 to 10 |
| Go | 61 | 12 | Complete track, modules 01 to 12. Module 12 is the project arc, `12-project-shortener`, with 3 lessons |
| Rust | 53 | 11 | Complete track, modules 01 to 11 |
| Python | 3 | 1 | Starter pack only, module `01-basics` with lessons `01-hello`, `02-variables`, and `03-functions`. Not a complete track |
| Total | 168 | 34 | |

Count method used: one `find` per track over `content/<track>` for paths under `lessons/` ending in `.json`, then one `find` over all of `content/` for the same pattern. Results: Dart 51, Go 61, Rust 53, Python 3, total 168.

## Run it locally

You need Bun and at least one language toolchain on your machine. Install only the language you want to learn first. Lessons that do not run code work with no toolchain at all.

| Runtime | Requirement |
| --- | --- |
| App server | Bun >=1.4.0 or Node >=20 |
| Companion | Bun only |

No logs or telemetry are collected anywhere by design.

Toolchain versions recorded in each track file, measured when those tracks passed the checker: Dart SDK 3.14.3 in `content/dart/track.json`, Go 1.25.4 in `content/go/track.json`, Cargo 1.97.1 in `content/rust/track.json`, and Python 3.12.3 in `content/python/track.json`. Your installed version can differ. The checker reports a skip, not a failure, when a tool is missing.

### Install and typecheck

```bash
bun install
bun run check
```

`bun run check` runs SvelteKit sync, then the type checker. Script name `check` is in `package.json`.

### Dev server and port

Ask Michael which port to use before the first start in a session. If no port is named for that run, use a free port at 5199 or above. For example, port 5200:

```bash
bun run dev --port 5200 --host 127.0.0.1
```

Open `http://127.0.0.1:5200`. If that port is busy, pick another free port at 5199 or above and open that address instead. Do not kill a process to free a port. Keep the terminal running while you learn.

Script name `dev` is in `package.json`. The setup page uses the same port form in `src/routes/setup/+page.svelte`.

### Production build

```bash
bun run build
bun run preview --port 5200 --host 127.0.0.1
```

`bun run build` runs the production build. Script names `build` and `preview` are in `package.json`. What the build output contains depends on the adapter. See Hosting a deployed copy below.

## Check content

### Whole tree check

```bash
bun run content:check
```

Run this from the repo root. Allow several minutes. The checker validates schema, ids, concept references, step order rules, and file sizes for the whole tree. It also compiles and runs every code-bearing step, every edit solution, and every edit starter through the real toolchains. Script name `content:check` is in `package.json` and is the command named in `content/AUTHORING.md` sections 8 and 11.

### Scoped snapshot check

Use this trick to check one track first, before a full run. The checker takes one optional path argument: the root folder that contains track folders. Default with no argument is `./content` in the repo. That is line 8 of `scripts/content-check.ts`.

```bash
mkdir -p /tmp/stepwise-scoped
cp -R content/python /tmp/stepwise-scoped/
bun run content:check -- /tmp/stepwise-scoped
```

Rules for the snapshot: the folder you pass contains track folders directly, for example `python/track.json` at the top level of the snapshot. Copy the whole track folder. Do not trim its `track.json` module list, because the checker reads modules and lessons from that file. Delete the snapshot when done.

Verified in this slice: the Python snapshot above checked 3 lessons and printed `content:check PASS (skips: 0, failures: 0)` in about 1.3 seconds on this machine. A larger track takes longer. Run the whole tree check before shipping, even when the scoped check passes.

## How code runs in lessons

Every Run or Check step tries three paths. You only need one path working.

1. The companion on your own machine, when a token is saved. See the next section. This path works for a deployed copy opened in your browser and for a local copy.
2. The app server, when the page is served by a local Stepwise server and no companion answers. No pairing step. This path only works for pages served by that local server.
3. A manual exercise folder. See Exercise folders below. This path needs no server and no companion, only the language toolchain.

Predict, fill-in, quiz, diagram, parsons, order, match, trace, spotbug, recall, and recap lessons work with no toolchain at all. Run and edit steps need one of the three paths above.

## Companion

The companion is a small program that runs lesson code on your machine. It binds `127.0.0.1` only. It needs Bun. With the companion or a local copy, code and tests run on your machine and never reach the lesson host; a deployed copy without the companion cannot run code steps.

In a repo clone, run:

```bash
bun run companion
```

Script name `companion` is in `package.json`. It runs `bun companion/index.ts`.

From a deployed copy, download the single file served from `static/downloads/stepwise-companion.mjs` in this repo, at `/downloads/stepwise-companion.mjs` on the site, then run:

```bash
bun stepwise-companion.mjs
```

Rebuild that bundle from current companion source with `bun run companion:bundle`.

First run creates `~/.config/stepwise/companion.json` and prints a pairing token, the port, and the config path. Default port is 18923. Later runs reuse the token and port stored in that config file. You can change the port in the config file, or set the `STEPWISE_COMPANION_PORT` environment variable before starting. Set `STEPWISE_COMPANION_CONFIG` to use a different config file path.

Paste the token into the Companion section on a Run or edit step in the lesson player. Save it there, set the port if your config uses a port other than 18923, and check the connection. With a token saved, Run and Check try the companion first, then fall back to the app server.

When the page itself is served over https, it cannot call the plain http companion, except loopback addresses that browsers treat as secure. Enter an https address for the companion instead, for example a tunnel URL from Tailscale, Cloudflare Tunnel, or ngrok. The port comes from that address. The setup page has tunnel steps.

The companion only answers browser origins listed in `allowedOrigins` in `~/.config/stepwise/companion.json`. If a step says `origin-not-allowed`, add the exact origin of the page you opened, for example `http://127.0.0.1:5200`, to `allowedOrigins`, save the file, then restart the companion. Keep the token on your machine. It is the check that stops other pages on your machine from asking the companion to run code.

## Updating

App clone: run `git pull`, then `bun install`.
Companion: re-run the installer for your system to update the bundle and launcher. It keeps your token.

## Progress: export, import, and reset

Progress has no account and no server file. Finished lessons, answers, and settings save in this browser only, in IndexedDB database `stepwise`, version 2, stores `finished`, `answers`, and `settings`. Opening this version 2 database with an older build cannot save progress; the data stays intact, and returning to the current build resumes saving. That storage is in `src/lib/progress/store.ts`. Clearing browser data for the site deletes it.

All three controls are on the home page, in the Settings section at the bottom of `/`.

| Control | Location | What it does |
| --- | --- | --- |
| Export progress | Home page, Settings, Progress file | Downloads one JSON file named `stepwise-progress.json` |
| Import progress | Home page, Settings, Progress file | Reads one JSON file, shows finished and answer counts, then merges with or replaces current progress only after you confirm |
| Reset | Home page, Settings, Reset | Two step confirm. Choose Reset progress, then Yes, reset progress, to delete all finished lessons, answers, and settings saved in this browser |

Export first if you are not sure. Import merges with current progress by default and keeps the newer copy of each lesson and answer; choose Replace everything to make the file your only progress. A failed import leaves current progress untouched and shows the error in Settings.

Sync progress: with the companion running, Setup and data → Sync progress on the dashboard merges this browser's progress with the companion's copy in `~/.config/stepwise/progress-sync.json`, so a phone and computer that point at the same companion match; phone progress stays device-local until it syncs.

## Exercise folders

An edit step can give you a downloadable exercise folder. This is the manual path. It needs no server and no companion.

The folder contains a `README.md` with the task and the check command for that language, the starter file or starter files, and the visible tests from the first test set of the step. Check commands by language, from `src/lib/content/exerciseFolder.ts`:

| Language | Check command to run in the folder |
| --- | --- |
| Go | `go test ./...` |
| Rust | `cargo test` |
| Dart | `dart test` |
| Python | `python3 -m unittest discover -s . -p "test_*.py" -v` |

Unzip the folder, edit the starter, run the check command in that folder, then paste your final code or test output back in the lesson as learner-attested. Passing the visible tests in the folder is the same check the player runs.

## Search index

Measurement for this handbook, taken in this slice: a small Bun script in `/tmp` imported `buildSearchIndex()` from `src/lib/content/load.server.ts`, ran it in the repo root, and measured `JSON.stringify(index)` in UTF-8 bytes.

| Measure | Value |
| --- | --- |
| Entries | 168 |
| JSON bytes | 200633 bytes |
| Average bytes per entry | 1194 bytes |
| Total bytes in the `say` field across entries | 113285 bytes |
| Total bytes in the `snippet` field across entries | 19833 bytes |
| Budget | 200 KB |

Budget reading matters here. As 200 KiB, which is 204800 bytes, the index is 4167 bytes under budget. As 200000 bytes, the index is 633 bytes over budget. Both readings are stated so the owner can settle which one counts.

Recommendation, for owner confirmation at M8 review, no code change in this slice: keep the current fields, including the full `say` text per lesson, for the M8 ship. Search by a word that appears only in step text is a designed feature, and truncating `say` would remove it. Remeasure before the next track or module is added, because headroom under the KiB reading is only 4167 bytes, about 3 to 4 average lessons. If the next measurement crosses the settled budget line, the owner chooses between raising the budget and truncating long fields, starting with `say`. This recommendation needs owner confirmation. It is not a decision taken here.

The live index is served by the app server at `/api/search-index`. See Hosting a deployed copy for what happens without a server.

## Hosting a deployed copy

Current state, stated honestly. The app uses `adapter-auto` from `@sveltejs/adapter-auto`, set in `vite.config.ts`. Run `bun run build` to produce a build. What that build contains depends on which hosting environment the adapter detects at build time. There is no static adapter in `package.json` today.

Code execution stays local in every case. With the companion or a local copy, lesson code runs on your machine and never reaches the lesson host; a deployed copy without the companion cannot run code steps. It runs through your companion first when a token is saved, then through the local app server when the page is served by that server, or through a manual exercise folder that you run yourself.

Custom packs imported through the dashboard appear in a locally served copy. A deployed copy needs a rebuild and redeploy by whoever runs it before custom packs appear there.

What works without an app server: reading lessons, and finishing predict, fill-in, quiz, diagram, parsons, order, match, trace, spotbug, recall, and recap steps. Progress still saves in your browser. What breaks without a server: the search index endpoint at `/api/search-index` cannot load, so home search shows its unavailable message and track pages still list every lesson. Run and edit steps show their runner panels: no server result, a prompt to pair the companion, and the exercise folder download for the manual path. Edit steps without a working runner can still be submitted as learner-attested from the folder check.

Two options are open. No decision is taken in this handbook. The open question Q2 in the plan settles at owner review. No adapter change is made in this slice.

Option A, stay on adapter-auto, the current state:

- Supported server hosts keep server endpoints and the runner remote function working, so the app server path and the search endpoint stay available.
- Build output depends on host detection at build time, so the same source can produce different output on different hosts.
- A static-only host may have no server to run endpoints or remote functions, so Run and Check would rely on the companion or manual folders there.

Option B, switch to adapter-static:

- Output is a predictable static build that any static host can serve, with no host detection step.
- The companion path and manual exercise folders still give learners a way to run code on a deployed static copy.
- Server-only parts would need rework or removal first: the app server runner remote function, the `/api/search-index` endpoint, and any server load that reads `content/` at request time would have to become build-time data or client data.

## How a content change ships

1. Edit one lesson JSON file under `content/<track>/modules/<module>/lessons/`. Follow `content/AUTHORING.md`. Register a new lesson id in the parent `module.json` lessons list. Without that registration the checker never sees the lesson. Do not edit app code to make a lesson pass.
2. Run the scoped snapshot check for that one track. See Scoped snapshot check above.
3. Run the whole tree check with `bun run content:check`. Allow several minutes. The new lesson passes or the change does not ship.
4. Run `bun run check` if any app code changed. It must finish with 0 errors.
5. Restart the local dev server, or rebuild with `bun run build` and restart or redeploy the production copy. A statically deployed copy needs the rebuild and redeploy step. A locally served dev copy reads content from disk, but restart after a content change if the lesson list looks stale.
6. Commit the content change, only when the owner asks for a commit.

## Content layout

```text
content/
  AUTHORING.md   the fixed authoring procedure
  dart/  go/  rust/  python/
    track.json
    modules/<module>/module.json
    modules/<module>/lessons/<lesson>.json
```

## Commands used in this handbook

Check method: every `bun run <script>` name in this file was checked against the `scripts` keys in `package.json` on 12 Dec 2026. Keys present are `dev`, `build`, `preview`, `prepare`, `check`, `check:watch`, `content:check`, and `companion`. `bun install` and `bun stepwise-companion.mjs` are not script names. `bun install` is the Bun install command used by the setup page. `bun stepwise-companion.mjs` runs the downloaded companion file named in the setup page. Content check rules and the edit and ship steps are from `content/AUTHORING.md`.

| Command | Script or file it runs | Verified in |
| --- | --- | --- |
| `bun install` | Installs dependencies from `package.json` | Setup page, Run it section of the old README |
| `bun run check` | `check` in `package.json` | `package.json`, `content/AUTHORING.md` section 8 |
| `bun run dev --port 5200 --host 127.0.0.1` | `dev` in `package.json` | `package.json`, setup page |
| `bun run build` | `build` in `package.json` | `package.json` |
| `bun run preview --port 5200 --host 127.0.0.1` | `preview` in `package.json` | `package.json` |
| `bun run content:check` | `content:check` in `package.json`, runs `bun scripts/content-check.ts` | `package.json`, `content/AUTHORING.md`, verified by running it on a Python snapshot in this slice |
| `bun run content:check -- /tmp/stepwise-scoped` | Same script, with the snapshot root as its first argument | `scripts/content-check.ts` line 8, verified by running it in this slice |
| `bun run companion` | `companion` in `package.json`, runs `bun companion/index.ts` | `package.json`, setup page |
| `bun stepwise-companion.mjs` | Runs `static/downloads/stepwise-companion.mjs` after download | Setup page, `static/downloads/` in repo |

## Licences

Stepwise itself, meaning the code, lessons, and documentation in this repo, is licensed under the GNU Affero General Public License version 3 or later (AGPL-3.0-or-later). See [LICENSE](./LICENSE). Anyone may use, copy, modify, and host it, including as a service, as long as modified versions made available to others also publish their source under the same licence.

Direct dependency licences, counts, and bundled component notes are in [THIRD-PARTY-LICENSES.md](./THIRD-PARTY-LICENSES.md). Summary from that file: of 26 direct dependencies, 22 are MIT, 2 are Apache-2.0, 1 is ISC, and 1 is OFL-1.1. The fancy components under `src/lib/components/fancy/` have no licence header in the installed files. That gap is stated in the licence file and needs an owner decision before any wider redistribution.

## Stack

Bun, TypeScript, SvelteKit 5 with runes, Tailwind CSS v4, Valibot schemas, SvelteKit remote functions for the app-server runner, shadcn-svelte components in `src/lib/components/ui/`, Shiki for code highlighting, and IndexedDB progress via `svelte-idb` with JSON export and import. No accounts: progress lives in your browser and exports to one file.

## Status

Personal learning tool, built milestone by milestone. Content is AI-generated and machine-checked. Official documentation is linked from every lesson recap rather than copied. This handbook is the local run handbook for the M8 documentation slice. It describes the catalog as counted on 12 Dec 2026. It does not change the hosting adapter. The search index recommendation and the hosting choice both wait for owner confirmation at M8 review.
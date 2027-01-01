# Stepwise

Stepwise is a browser-based coding lesson app. Learn Dart, Go, Rust, and Python through short visual steps: worked code, predictions, quizzes, exercises, and checked solutions.

Lessons run locally on the learner's machine. Progress stays in the browser. No account or telemetry is required.

## Learning paths

| Track  | Lessons | Modules | Status       |
| ------ | ------: | ------: | ------------ |
| Dart   |      51 |      10 | Complete     |
| Go     |      61 |      12 | Complete     |
| Rust   |      53 |      11 | Complete     |
| Python |       3 |       1 | Starter pack |

## Quick start

Requirements:

- [Bun](https://bun.sh/) 1.4 or newer
- A language toolchain only for tracks you plan to run code in
- Node.js 20 or newer is optional for app tooling

```bash
git clone <repository-url>
cd stepwise
bun install
bun run dev
```

Open the local URL printed by Vite. Stepwise runs on the learner's machine; lesson code is not sent to a Stepwise server.

## Run code from lessons

Each Run or Check step can use one of these paths:

1. **Companion** — runs code on the local machine and works with local or deployed Stepwise copies.
2. **Local app server** — runs code only when the lesson page is served by a local Stepwise server.
3. **Exercise folder** — downloads the starter and visible tests for manual local execution.

Predict, fill-in, quiz, diagram, Parsons, ordering, matching, trace, spot-the-bug, recall, and recap steps do not need a language toolchain.

## Companion

The companion runs lesson code on the local machine. It listens only on `127.0.0.1` and requires Bun.

For a repository clone:

```bash
bun run companion
```

For a deployed copy, download the companion bundle from `/downloads/stepwise-companion.mjs`, then run:

```bash
bun stepwise-companion.mjs
```

On first start, the companion creates `~/.config/stepwise/companion.json`, prints a pairing token and port, and defaults to port `18923`. Enter that token and port in the lesson's Companion settings.

Configuration:

- `STEPWISE_COMPANION_PORT` — override the listening port.
- `STEPWISE_COMPANION_CONFIG` — use a different config file.
- `allowedOrigins` — browser origins permitted to run code through the companion.

When opening Stepwise over HTTPS, browsers cannot normally connect to a plain HTTP companion. Use a tunnel or expose the companion through an HTTPS endpoint.

## Exercise folders

Some edit steps provide a downloadable exercise folder containing the task, starter file, README, and visible tests.

| Language | Check command                                         |
| -------- | ----------------------------------------------------- |
| Go       | `go test ./...`                                       |
| Rust     | `cargo test`                                          |
| Dart     | `dart test`                                           |
| Python   | `python3 -m unittest discover -s . -p "test_*.py" -v` |

Unzip the folder, edit the starter, and run the check command inside it. Passing the visible tests is the same manual check used by the lesson player.

## Progress

Progress uses browser IndexedDB. It is not stored in an account or on the Stepwise server.

The home page Settings section provides:

- **Export progress** — download `stepwise-progress.json`.
- **Import progress** — merge or replace progress from a JSON file.
- **Reset** — remove finished lessons, answers, and settings.

Export first if progress matters. Clearing site data in the browser deletes local progress.

The companion can also sync progress through `~/.config/stepwise/progress-sync.json` when used from Setup and data → Sync progress on the dashboard.

## Development

```bash
bun install
bun run check
bun test
bun run dev
bun run build
bun run preview
```

Validate lesson content:

```bash
bun run content:check
```

Check one track snapshot:

```bash
mkdir -p /tmp/stepwise-scoped
cp -R content/python /tmp/stepwise-scoped/
bun run content:check -- /tmp/stepwise-scoped
rm -rf /tmp/stepwise-scoped
```

The snapshot must contain a complete track folder, including `track.json`.

## Content authoring

Lessons live in JSON under:

```text
content/
  dart/
  go/
  rust/
  python/
    track.json
    modules/
      <module>/
        module.json
        lessons/
          <lesson>.json
```

Follow [content/AUTHORING.md](./content/AUTHORING.md) for the authoring and validation rules. Register every new lesson in its parent `module.json`; otherwise the content checker will not include it.

After editing content:

1. Run the scoped check for the changed track.
2. Run `bun run content:check` for the whole content tree.
3. Run `bun run check` if app code changed.
4. Run `bun test` for application changes.

The checker validates lesson structure and compiles or runs code samples with available language toolchains.

## AI agents

The `llms.txt` files provide machine-readable project documentation.

- `/llms.txt` — generated project handbook and catalog entry point.
- `/llms-full.txt` — handbook plus authoring and prompt documentation.
- `/sitemap.xml` — public lesson and route URLs.

Regenerate machine-readable documentation after route or content changes:

```bash
bun scripts/build-llms.ts
```

Do not edit `static/llms.txt` or `static/llms-full.txt` by hand.

## Hosting

The app currently uses `@sveltejs/adapter-auto`. `bun run build` creates a deployable build, but server endpoints and output shape depend on the detected host environment.

Code execution remains local. Hosted copies can use the companion or downloadable exercise folders. Server hosts also support the app-server runner and `/api/search-index`.

Static-only hosts need build-time content data and a reworked search endpoint because those server features will not be available at runtime.

## Stack

- Bun
- TypeScript
- SvelteKit 5 with runes
- Tailwind CSS
- Valibot
- SvelteKit remote functions
- shadcn-svelte and Bits UI
- Shiki
- IndexedDB progress storage

## License

Stepwise code, lessons, and documentation are licensed under [AGPL-3.0-or-later](./LICENSE). Hosted modifications available to users must publish their source under the same license.

Third-party dependency information is listed in [THIRD-PARTY-LICENSES.md](./THIRD-PARTY-LICENSES.md).

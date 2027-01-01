# Stepwise

Stepwise turns AI-generated JSON into interactive lessons for programming languages, frameworks, tools, and other technical topics. Use any AI that can follow the Stepwise prompt to create lessons, then import them without writing app code for each topic.

The included Dart, Go, Rust, and Python lessons are starter content. Lesson progress stays in your browser, and code runs on your machine. No Stepwise account or telemetry is required.

## Starter content

The included Dart, Go, Rust, and Python lessons are starting points, not a limit on what Stepwise can teach. They show the lesson format and give you material to learn from right away.

| Track  | Lessons | Modules | Included content |
| ------ | ------: | ------: | ---------------- |
| Dart   |      51 |      10 | Starter lessons  |
| Go     |      61 |      12 | Starter lessons  |
| Rust   |      53 |      11 | Starter lessons  |
| Python |       3 |       1 | Starter lessons  |

## Make lessons about what you want to learn

Stepwise lessons are content, not app code. A lesson is stored as JSON, so you can create and share lessons for programming languages, frameworks, tools, and other technical topics without building a new page for each subject.

Use the **Setup → Build with AI** page in Stepwise:

1. Choose an existing track or start a new language track.
2. Copy the prompt. It includes the Stepwise format and, when you choose an existing track, enough of its catalog for the AI to continue it.
3. Ask any AI that can follow the prompt to make lessons for your topic and learner level.
4. Paste the AI's JSON reply into Stepwise and import it. Stepwise needs no account or API key, and you do not need to upload files.

The app checks the reply and adds the lessons to your local content. You can also import the same JSON into a repository clone and validate it with `bun run content:check`.

**Runner note:** Stepwise can teach topics without executing code, using explanations, predictions, quizzes, diagrams, and other lesson steps. Built-in code runners currently support Dart, Go, Rust, and Python. Lessons for another language can still be imported and can use non-running lesson steps; running or testing that language's code requires adding a runner profile to the app.

## Quick start

Requirements:

- [Bun](https://bun.sh/) 1.4 or newer
- A language toolchain only for tracks you plan to run code in
- Node.js 20 or newer is optional for app tooling

```bash
git clone https://github.com/Michael-Obele/stepwise.git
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

## Optional: download an exercise folder

A downloadable exercise folder is one way to work on an edit step without the app runner. It is not the only lesson format or the limit of what Stepwise can teach. The folder contains that step's task, starter file, README, and visible tests.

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

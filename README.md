# Stepwise

Learn Dart, Go, and Rust one click at a time.

Stepwise is a personal learning site where every lesson is a short sequence of visual steps: a worked example with highlighted code, a prediction question, then code you complete or write yourself, checked by real tests. Lessons do not live in pages or a database. Each lesson is one JSON file in `content/`, written by an AI agent following `content/AUTHORING.md`, then proven by a checker that compiles and runs every code sample with the real Dart, Go, and Rust toolchains before the lesson is allowed to exist.

## Run it

You need Bun and at least one of the Dart, Go, or Rust toolchains on your machine.

```bash
bun install
bun run dev --port 5200 --host 127.0.0.1
```

Open `http://127.0.0.1:5200`. Lessons that run code execute through the app server (when served locally) or through the companion below; predict, fill-in, quiz, diagram, and recap lessons work with no toolchain at all.

## Companion (run code from any deployed copy)

The site can be served from anywhere because code never runs on the lesson host. Learners run a tiny loopback-only companion on their own PC:

```bash
bun run companion
```

It prints a pairing token on first run. Paste the token (and port, default `18923`) into the Companion section on any Run or edit step. Code and tests then run locally through fixed toolchain profiles; the companion binds `127.0.0.1` only, requires the token, and only answers browser origins listed in its config file (`~/.config/stepwise/companion.json`).

Without the companion, edit steps offer downloadable exercise folders (starter code plus visible tests) that you run locally, then paste results back as learner-attested.

## Content

```text
content/
  AUTHORING.md   the fixed authoring procedure
  dart/  go/  rust/
    track.json
    modules/<module>/module.json
    modules/<module>/lessons/<lesson>.json
```

Validate the whole tree (schema, sequence rules, compile-and-run of every sample and exercise):

```bash
bun run content:check
```

## Stack

Bun, TypeScript, SvelteKit 5 (runes), Tailwind CSS v4, Valibot schemas, SvelteKit remote functions for the app-server runner, IndexedDB progress via `svelte-idb` with JSON export/import. No accounts: progress lives in your browser and exports to one file.

## Status

Personal learning tool, built milestone by milestone (see the plan history in commit messages). Content is AI-generated and machine-checked; official documentation is linked from every lesson's recap rather than copied.
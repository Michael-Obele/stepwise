# Stepwise agent notes

Stepwise is a SvelteKit app for learning to code in the browser. Lesson code
runs on the learner's own machine, never on a Stepwise server.

## Stack

- **Runtime and tooling:** Bun is the only package manager and runner. Use `bun` and `bunx`, never npm, pnpm, or yarn. Dev server: `bun run dev`.
- **Framework:** SvelteKit 5 with runes only: `$state`, `$props`, `$derived`, `$effect`, `$bindable`. Events use modern attributes (`onclick`, `oninput`), and `$app/state` replaces `$app/stores`.
- **Language:** TypeScript.
- **Styling:** Tailwind CSS v4 with the tokens in `src/routes/layout.css`. Controls use `rounded-md`, containers `rounded-xl`, and semantic hover utilities (`hover-invert`, `hover-accent`, `hover-link`, `hover-edge`, `hover-quiet`, `hover-surface`).
- **Validation:** Valibot.
- **UI:** shadcn-svelte and Bits UI components installed under `src/lib/components/ui/`. See the UI rule below.
- **Icons:** `@lucide/svelte` only, imported per icon (for example `import ArrowRight from '@lucide/svelte/icons/arrow-right'`). Use them for status, direction, or an action affordance, never as decoration.

## UI rule

Use shadcn-svelte components to the max. Prefer shadcn-svelte and Bits UI
primitives over hand-rolled HTML controls. Verify names, props, and install
commands with the shadcn-svelte MCP, and add missing components with the CLI
(`bunx shadcn-svelte@latest add <name>`), never hand-write upstream source.

## Prompt skill

Run the prompt-improver skill every time: look up facts in the repo and
memory, choose sensible defaults, act in the same turn, and only ask one
batched question for genuine owner forks.

## Quality gate

- Run `bun run check` after substantive edits and fix errors immediately. Only warnings may stand.
- Run `bun test`. Add or update tests for the logic you change.
- Run `bun run content:check` after content changes. Lessons must pass, with skips allowed only for tracks that have no runner profile yet.
- Format only the files you edited, never the whole project.

## Commands

- `bun run check` type-checks with svelte-check.
- `bun test` runs the test suite.
- `bun run content:check` checks lessons in `content/`.
- `bun run content:import <reply.json>` expands an AI reply into a content folder.
- `bun run companion` and `bun run companion:bundle` run or rebuild the companion.
- Ask which port to use before starting a dev server, and never restart a server someone else is running.

## Content and components

- Content lives in `content/` (one folder per track). Player components live in `src/lib/components/player/`.
- Import flow: `/setup/build` copies the prompt and accepts an AI reply (`stepwise-add` or legacy pack, lesson, module) through `resolveImport` in `src/lib/content/pack.ts`. The companion writes files under the content root; without it, download the zip.
- `/lessons` lists every installed track, module, and lesson, read fresh from disk.

## URL rule

URLs are not contracts. No outside users bookmark our links, so treat paths
as internal names: rename freely to keep them honest and uniform, update
every internal link in the same change, and add a redirect for the old path
only when cheap.

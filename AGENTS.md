# Stepwise agent notes

Stepwise is a SvelteKit app for learning to code in the browser. Lesson code
runs on the learner's own machine, never on a Stepwise server.

- Stack: Bun, SvelteKit with Svelte 5 runes, TypeScript, Tailwind CSS v4,
  shadcn-svelte components.
- UI rule: use shadcn-svelte components to the max. Prefer shadcn-svelte and
  Bits UI primitives over hand-rolled HTML controls. Verify names, props, and
  install commands with the shadcn-svelte MCP, and add missing components with
  the CLI (`bunx shadcn-svelte@latest add <name>`), never hand-write upstream
  source.
- Prompt skill: run the prompt-improver skill every time: look up facts in the
  repo and memory, choose sensible defaults, act in the same turn, and only
  ask one batched question for genuine owner forks.
- Commands: `bun run check` (sync and type check), `bun test`,
  `bun run content:check` (lesson checker). Ask which port to use before
  starting a dev server; never restart a server someone else is running.
- Content lives in `content/` (one folder per track). Player components
  live in `src/lib/components/player/`.
- URL rule: URLs are not contracts. No outside users bookmark our links, so
  treat paths as internal names: rename freely to keep them honest and
  uniform, update every internal link in the same change, and add a redirect
  for the old path only when cheap.

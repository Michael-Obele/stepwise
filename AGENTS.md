# Stepwise agent notes

Stepwise is a SvelteKit app for learning to code in the browser. Lesson code
runs on the learner's own machine, never on a Stepwise server.

- Stack: Bun, SvelteKit with Svelte 5 runes, TypeScript, Tailwind CSS v4,
  shadcn-svelte components.
- Commands: `bun run check` (sync and type check), `bun test`,
  `bun run content:check` (lesson checker). Ask which port to use before
  starting a dev server; never restart a server someone else is running.
- Content lives in `content/` (one folder per track). Player components
  live in `src/lib/components/player/`.
- URL rule: URLs are not contracts. No outside users bookmark our links, so
  treat paths as internal names: rename freely to keep them honest and
  uniform, update every internal link in the same change, and add a redirect
  for the old path only when cheap.

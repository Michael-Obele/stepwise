# Stepwise agent notes

Stepwise is a SvelteKit app for learning to code in the browser. Lesson code
runs on the learner's own machine, never on a Stepwise server.

## Tech Stack & Architecture

- **Runtime & Tooling:** Bun (`bun`, `bunx`) is the ONLY package manager and task runner. Dev server: `bun run dev` — ask which port to use first, and never restart a server someone else is running.
- **Framework:** SvelteKit 5 with runes only (`$state`, `$props`, `$derived`, `$effect`, `$bindable`). Events use modern attributes (`onclick`, `oninput`); `$app/state` replaces `$app/stores`.
- **Language:** TypeScript.
- **Styling:** Tailwind CSS v4 with the tokens in `src/routes/layout.css`. See the styling rules below.
- **Database:** none in this repo today. If one is introduced, use Drizzle ORM + `drizzle-kit` with PostgreSQL (Neon via `drizzle-orm/neon-http`), hand-author the schema with `pgTable`, and export one client from `$lib/server/db`.
- **Authentication:** none in this repo today. If introduced, prefer Better Auth (WorkOS is the alternative).
- **Validation:** Valibot.
- **Icons:** `@lucide/svelte` only (NEVER `lucide-svelte`), imported per icon (`import ArrowRight from '@lucide/svelte/icons/arrow-right'`). Use sparingly — status, direction, or an action affordance. No decorative filler, no `Sparkles`/AI-style icons on buttons, headings, or dropdown options; prefer text-only labels, because a control should communicate its purpose without its icon.
- **Components:** shadcn-svelte primitives and Bits UI under `src/lib/components/ui/`. Never hand-write them — install via the official CLI commands verified with the shadcn-svelte MCP.

## Coding Conventions

### Quality Gate

- **Formatting:** format only the files you edited, never the whole project: `bunx prettier --write <path>`, then `bunx prettier --check <path>` on the same path.
- **Checking:** run `bun run check` (the script in `package.json`) after substantive edits. Fix errors immediately; only warnings may stand.
- **Tests:** run `bun test`. Add or update tests for the logic you change.
- **Content:** run `bun run content:check` after content changes. Lessons must pass, with skips allowed only for tracks that have no runner profile yet.
- **Error handling:** use `<svelte:boundary>` for async operations so loading and error states are handled gracefully.

### Comments

- **Short, or none:** two lines at most, and only when the code cannot say it (the why, a constraint, a workaround). The code carries the meaning.
- **Never narrate:** no comment restating the next line, no numbered walkthroughs, no `@param`/`@returns` essays, no restating names or types.

### Package Management

- **Bun only:** `bun` / `bunx` in any command, docs example, or lockfile — never `npm`, `pnpm`, or `yarn`. Convert them to Bun equivalents.
- **Installation:** `bun add <package>` or `bunx <package>` for one-time use. Never edit `package.json` directly.
- **Research:** check compatibility, necessity, and maintenance before installing (especially Svelte 5 compatibility and bundle size).

### Svelte 5 Runes

Always use Svelte 5 runes for reactivity. Never use legacy `export let` or `$:`.

- `$state(value)`: reactive state; `$state.raw` for large objects/arrays needing no deep reactivity.
- `$props()`: component props, destructured — `let { prop1, prop2 } = $props();`.
- `$derived(expression)`: derived state; `$derived.by(() => ...)` for complex logic.
- `$effect(() => ...)`: side effects (DOM, timers) only — never for state synchronization.
- `$bindable()`: a prop that is bindable, for two-way communication.
- **Events:** modern attributes (`onclick`, `onsubmit`, `onchange`) directly on elements.

### Svelte 4 → 5 (never use these)

`export let` → `$props()` · `$:` → `$derived()`/`$effect()` · `on:click` → `onclick` ·
`createEventDispatcher` → callback props · `<slot />` → `{@render children()}` ·
`beforeUpdate`/`afterUpdate` → `$effect.pre`/`$effect` · `<svelte:component>` → render it
directly · `new Component()` → `mount()` · `$$props`/`$$restProps` → `$props()` destructuring ·
Svelte stores → runes for component state · class components → functions. Top-level `let` is
never reactive — use `$state()`. Use `$app/state`, not `$app/stores`.

### Data Fetching & Mutations (Remote Functions)

Default to **Remote Functions** over `+page.server.ts` actions for mutations. They are enabled in `vite.config.ts` via `experimental.remoteFunctions`. Put them in `src/lib/remote/*.remote.ts` and re-export each one **by name** (never `export *`) from `src/lib/remote/index.ts` so they stay discoverable.

- **Flavors:** `query` (reads — `refresh()`, `loading`, `error`) · `form` (mutations via `<form>` + `enhance`, with progressive enhancement) · `command` (script/button mutations with no form) · `prerender` (build-time data).
- **Forms:** use the `form` object and its fields — `form.fields.name.as('text')` — bound to native elements; let native submission or `enhance()` handle the interaction. Never hand-roll an `async handleSubmit`.
- **Validation:** always validate with a Standard Schema library, preferably **Valibot**, plus `preflight(schema)` for client-side checks where useful.
- **Efficiency:** `query.batch` for related fetches; `submit().updates(query)` to refresh the UI after a mutation.
- `+page.server.ts` / `+layout.server.ts` are only for initial `load` functions.

### Database Access

Only applies if a database is added (there is none today): `bunx drizzle-kit push` for rapid prototyping; `bunx drizzle-kit generate` then `bunx drizzle-kit migrate` for stable environments.

### Accessibility (AAA)

- **AAA or it isn't done:** every page or route must pass WCAG AAA — sufficient contrast, legible sizes and weights, clear hierarchy, nothing too small or too faint. Audit and fix after every change to a page or route, before finalizing.

### Styling & UI Design

- **Gradients:** NEVER use gradients; prefer solid colors, clean layouts, and professional minimalist aesthetics.
- **Tailwind v4:** use semantic tokens from `src/routes/layout.css`. Avoid hardcoded HSL/Hex strings in components.
- **Tokens in use:** controls use `rounded-md`, containers `rounded-xl`; semantic hover utilities are `hover-invert`, `hover-accent`, `hover-link`, `hover-edge`, `hover-quiet`, `hover-surface`.
- **Responsive:** use standard Tailwind responsive prefixes (e.g., `lg:flex-row`).
- **Utility:** use the `cn` utility (clsx + tailwind-merge) from `$lib/utils` for conditional class merging.

### Svelte Inspector

Always enable the Svelte inspector (hover an element → click to open its source in the editor). The option block is identical everywhere:

```js
vitePlugin: {
	inspector: {
		toggleKeyCombo: 'alt-x',
		showToggleButton: 'active',
		toggleButtonPos: 'bottom-left'
	}
},
```

Placement depends on where the project keeps its Svelte config — put the block in exactly ONE of these, never both:

- **`svelte.config.js` / `svelte.config.ts`** (classic layout): add `vitePlugin` as a top-level key, beside `kit`.
- **`vite.config.ts`** (SvelteKit ≥ 2.62 where config is passed inline to the `sveltekit()` plugin): add the same block inside the `sveltekit({...})` argument. When config is passed inline, `svelte.config.js` is ignored (SvelteKit prints a warning if the file exists).

Decide by inspection: whichever file actually holds `adapter()` / `kit` options configures the project — put `vitePlugin` there. This repo passes config inline to `sveltekit()` in `vite.config.ts` (there is no `svelte.config.js`), so the block belongs there. It currently has only `inspector: true`; upgrade it to the full block.

### UI Annotations (sv-agentation)

- **Install:** `bun add sv-agentation` (https://sv-agentation.com/) — already installed here.
- **Mount:** once in the root layout (`src/routes/+layout.svelte`), beside `{@render children()}` — dev-only, browser-only. The current mount uses `{ toolbarPosition: 'top-left' }`.
- **What it does:** turns clicked elements into structured notes you copy as markdown context for AI agents.

```svelte
<script lang="ts">
	import { Agentation, type AnnotationProps } from 'sv-agentation';
	import { browser, dev } from '$app/env';

	let playgroundAnnotationProps: AnnotationProps = {
		toolbarPosition: 'bottom-right',
		outputMode: 'forensic',
		pauseAnimations: true,
		clearOnCopy: true,
		includeComponentContext: false,
		includeComputedStyles: false
	};
</script>

{#if browser && dev}
	<Agentation {...playgroundAnnotationProps} />
{/if}
```

## Key Files & Directories Pattern

- `src/lib/remote/`: data fetching and mutations (`*.remote.ts`, re-exported by name from `index.ts`).
- `src/lib/components/ui/`: shadcn-svelte / Bits UI components (CLI-generated).
- `src/lib/components/`: shared components grouped by area (`landing/`, `player/`, `setup/`, `track/`, `ui/`, ...); route-specific components live in folders named after the route.
- `src/routes/`: router logic. Use `+page.server.ts` or `+layout.server.ts` ONLY for initial `load` functions.
- `static/`: static assets.
- `content/`: one folder per track; `companion/`: companion CLI; `scripts/`: content tooling; `tests/`: test suite; `plan/` and `design-system/`: project docs.

## Content and components

- Content lives in `content/` (one folder per track). Player components live in `src/lib/components/player/`.
- Import flow: `/setup/build` copies the prompt and accepts an AI reply (`stepwise-add` or legacy pack, lesson, module) through `resolveImport` in `src/lib/content/pack.ts`. The companion writes files under the content root; without it, download the zip.
- `/lessons` lists every installed track, module, and lesson, read fresh from disk.

## Commands

- `bun run check` type-checks with svelte-check.
- `bun test` runs the test suite.
- `bun run content:check` checks lessons in `content/`.
- `bun run content:import <reply.json>` expands an AI reply into a content folder.
- `bun run companion` and `bun run companion:bundle` run or rebuild the companion.

## URL rule

URLs are not contracts. No outside users bookmark our links, so treat paths
as internal names: rename freely to keep them honest and uniform, update
every internal link in the same change, and add a redirect for the old path
only when cheap.

## Skills — load them by situation

~90 personal skills are installed (available in every workspace, not in this repo). Each one's name
and description is already in your context, so **do not improvise a workflow a skill already
defines — load the skill and follow it.** The mapping below covers the ones that are mandatory or
easy to get wrong, not all of them: reach for anything else on your own, and if a skill is missing
in your harness, skip it and say so.

**Always**

- Starting any work, or asked what was decided before → `sepia` (recall _before_ answering; persist
  durable decisions, facts and preferences _after_)
- Any `.svelte` / `.svelte.ts` file → `svelte-code-writer` (documentation lookup + code analysis)
- Before reporting a change done, committing, or opening a PR → `forge-review-gates`
- Before building a feature or changing behaviour → `brainstorming`
- Before adding a dependency or a new abstraction → `ponytail` (is it needed at all?)
- `prompt-improver` when the harness provides it: look up facts in the repo and memory, choose
  sensible defaults, act in the same turn, and ask one batched question only for genuine owner forks

**Build**

- Multi-step work from a spec → `writing-plans` · shaping a module's interface → `codebase-design` ·
  sanity-checking a state model or UI idea → `prototype` · naming things and recording decisions →
  `domain-modeling` · restructuring modules → `improve-codebase-architecture`
- Stress-testing a plan or design before committing to it → `grilling` · a hard problem that needs
  first-principles thinking → `ultrathink`
- Svelte reactivity or performance → `svelte-core-bestpractices`
- New page or component in shadcn-svelte → `shadcn-sveltekit-design` · design tokens and theming →
  `tailwind-design-system`
- Visual direction or typography → `frontend-design` · palettes, styles, charts → `ui-ux-pro-max` ·
  critiquing or polishing existing UI → `impeccable`
- Accessibility → `fixing-accessibility` · page load and Core Web Vitals → `web-perf`
- Landing page, pricing or checkout → `conversion-psychology` · marketing copy → `copywriting`

**Backend & auth**

- Auth from scratch → `create-auth-skill` · config, sessions, adapters → `better-auth-best-practices`
- Orgs, teams, RBAC → `organization-best-practices` · email verification and password reset →
  `email-and-password-best-practices` · MFA, TOTP, backup codes →
  `two-factor-authentication-best-practices`
- CAPTCHA on a form → `turnstile-spin` · deploying to Cloudflare → `wrangler` +
  `workers-best-practices` · Workers, Durable Objects, Agents SDK or transactional email →
  `cloudflare` · `durable-objects` · `agents-sdk` · `cloudflare-email-service`

**Quality**

- Feature test-first → `tdd` · a hard bug or perf regression → `diagnosing-bugs` · superseded `as`
  casts in tests → `migrate-to-shoehorn`
- Unused code, duplication, changed-code risk → `fallow`
- Reviewing a branch or PR since a point → `code-review` · compressed review comments →
  `caveman-review` · commit messages → `caveman-commit` · merge or rebase conflict →
  `resolving-merge-conflicts` · pre-commit hooks → `setup-pre-commit`

**Research & web**

- Scraping, crawling, or watching a page → `tomoshibi` · verified multi-source research →
  `deep-research` · primary-source research saved into the repo → `research`
- GitHub operations → `gh-cli` · browser automation → `effing-use` · a setup step only a human can
  perform → `wizard`

**Context economy**

- Long session, want fewer tokens → `caveman` · compressing memory or instruction files →
  `caveman-compress` · ending a session or switching AI with context intact → `handoff` (+ `claude-handoff`)
- Delegating to subagents → `cavecrew` · parallel workers → `swarm-orchestration` +
  `subagent-driven-development` · authoring a new skill or agent → `writing-skills` +
  `writing-for-agents` + `skill-creator` · a capability we lack → `find-skills`

<!-- shadcn-lint:start (managed block: keep in sync with AI-Plans/.agents/skills/shadcn-lint/SKILL.md) -->
## Design-system lint (@shadcn/lint)

- Enforced by the `shadcn-lint` skill: load it before setting up or configuring `@shadcn/lint`, and read `docs/agent/shadcn-lint.md` when present.
- If `@shadcn/lint` is not installed yet, set it up on the next UI touch following that skill: it detects this project's existing linter (ESLint, Oxlint, Vite+, Biome, or none) and registers the plugin there without replacing it. Svelte/Vue projects with no linter get ESLint + `svelte-eslint-parser`, because Oxlint reads only `<script>` blocks and misses markup classes.
- After UI changes, run the project lint command (`bun run lint` in Bun projects) and fix every `@shadcn/lint` error. Follow the suggested alternative (size prop, theme token, spacing on the parent); do not suppress a rule without stating the design reason.
<!-- shadcn-lint:end -->

// Generates static/llms.txt and static/llms-full.txt from the repo itself.
// Run: bun scripts/build-llms.ts   (counts are computed from content/, never typed in)
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const REPO = "https://github.com/Michael-Obele/stepwise";
const BLOB = REPO + "/blob/main";

async function readJson(path: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
}

interface TrackRow {
  id: string;
  title: string;
  modules: number;
  lessons: number;
  languageVersion: string;
  profile: string;
}

async function catalog(): Promise<TrackRow[]> {
  const rows: TrackRow[] = [];
  for (const entry of await readdir("content", { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const track = await readJson(
      join("content", entry.name, "track.json"),
    ).catch(() => null);
    if (!track) continue;
    let lessons = 0;
    for (const mod of await readdir(join("content", entry.name, "modules"), {
      withFileTypes: true,
    })) {
      if (!mod.isDirectory()) continue;
      const files = await readdir(
        join("content", entry.name, "modules", mod.name, "lessons"),
      ).catch(() => []);
      lessons += files.filter((f) => f.endsWith(".json")).length;
    }
    rows.push({
      id: String(track.id),
      title: String(track.title),
      modules: Array.isArray(track.modules) ? track.modules.length : 0,
      lessons,
      languageVersion: String(track.languageVersion ?? ""),
      profile: String(track.profile ?? ""),
    });
  }
  return rows.sort((a, b) => a.id.localeCompare(b.id));
}

const tracks = await catalog();
const totalLessons = tracks.reduce((n, t) => n + t.lessons, 0);
const totalModules = tracks.reduce((n, t) => n + t.modules, 0);

const catalogTable = [
  "| Track | URL | Modules | Lessons | Toolchain measured |",
  "| --- | --- | --- | --- | --- |",
  ...tracks.map(
    (t) =>
      `| ${t.title} | /${t.id} | ${t.modules} | ${t.lessons} | ${t.languageVersion} |`,
  ),
  `| Total | /lessons | ${totalModules} | ${totalLessons} | |`,
].join("\n");

const llmsTxt = `# Stepwise

> Stepwise is a free, open-source site for learning to code one click at a time. Lessons are short sequences of visual steps (a worked example, a prediction question, then code you complete or write), checked by real tests. There are no accounts: progress saves in the learner's browser only, and lesson code runs on the learner's own machine, never on a Stepwise server.

This file is the entry point for AI agents. Fetch it from any Stepwise origin at \`/llms.txt\`. For the full text of every document named below in one file, fetch \`/llms-full.txt\` instead. Repo files are linked with absolute GitHub URLs so they work from any deployed copy.

## Start here

- [Full text for AI agents](llms-full.txt): README handbook, content authoring guide, curriculum skill, and pack prompt concatenated, with the live catalog below.
- [README handbook](${BLOB}/README.md): how the site works, how to run and host it, how code execution works, progress export/import, licences.
- [Source repository](${REPO}): AGPL-3.0-or-later. Clone it to run your own copy.

## Catalog (generated from content/ by scripts/build-llms.ts)

${catalogTable}

- [All lessons](/lessons): every installed track, module, and lesson, with search.
- [Lesson types](/lesson-types): every step type the player supports (predict, fill-in, quiz, diagram, parsons, order, match, trace, spotbug, recall, recap, run, edit).

## How to use the site (for a learner)

1. Open a track (${tracks.map((t) => "`/" + t.id + "`").join(", ")}) and pick a module, or open [All lessons](/lessons).
2. Each lesson is a sequence of steps: read a worked example, predict what code does, answer, then complete or write code. Non-code steps need no setup.
3. Run and edit steps need one of three paths, in this order: the companion app on your machine (paired with a token), a locally served Stepwise copy, or a downloadable exercise folder you check yourself. A deployed copy with neither companion nor local server cannot run code steps.
4. Progress saves in the browser (IndexedDB). Export, import, and reset live in Settings at the bottom of the [home page](/). No account, no server copy.
5. [Dashboard](/dashboard): your progress, plus companion pairing and progress sync when a companion is connected.

## How to run or host your own copy

- Requirements: Bun >= 1.4.0 (app server and companion) plus the toolchain for the language you learn (Dart, Go, Rust, or Python). Lessons without code steps need no toolchain.
- Install and typecheck: \`bun install\`, then \`bun run check\`.
- Dev server: \`bun run dev --port 5200 --host 127.0.0.1\` (pick any free port >= 5199; do not kill another process to free one).
- Production: \`bun run build\`, then \`bun run preview\`. The app uses adapter-auto; what the build contains depends on the detected host.
- Tests: \`bun test\`. Content check: \`bun run content:check\` (compiles and runs every shipped code sample with the real toolchains; allow several minutes).
- Companion (runs lesson code on the learner's machine, binds 127.0.0.1 only): \`bun run companion\` in a clone, or download [stepwise-companion.mjs](/downloads/stepwise-companion.mjs) and run \`bun stepwise-companion.mjs\`. Installers: [install-companion.sh](/install-companion.sh), [install-companion.ps1](/install-companion.ps1). Rebuild the bundle with \`bun run companion:bundle\`.
- Setup pages on the site: [Setup](/setup), [Run code on your machine](/setup/run), [Build your own lessons](/setup/build), [Progress and help](/setup/help). \`/guide\` redirects to \`/setup\`.

## Key pages

- [Home](/): what Stepwise is, track list, settings (progress export/import/reset).
- [About](/about): why Stepwise exists.
- [Setup](/setup): companion install, pairing, tunnels, and data sync.
- [Build your own lessons](/setup/build): copy the AI prompt, paste the AI reply, import a track or lesson pack.
- [Dashboard](/dashboard): progress overview and companion controls.
- [Sitemap](sitemap.xml): every public page URL, generated from the live catalog.

Page patterns: \`/{trackId}\` (track), \`/{trackId}/{moduleId}\` (module), \`/learn/{trackId}/{lessonId}\` (lesson player), \`/preview/{trackId}/{lessonId}\` (preview), \`/concepts/{trackId}/{conceptId}\` (concept).

## Machine-readable endpoints

- [Search index](/api/search-index): JSON index of every lesson (id, title, concept, snippet) served by the app server.
- \`/content-files/{trackId}/track.json\` and \`/content-files/{trackId}/modules/{moduleId}/module.json\`: raw catalog JSON as installed.
- [Companion bundle](/downloads/stepwise-companion.mjs): the single-file companion program.
- [Build curriculum skill](/build-curriculum-skill.md): the skill an AI follows to generate Stepwise lessons.
- [Build a pack prompt](/prompts/build-stepwise-pack.md): the prompt the setup page gives learners to paste into an AI.
- This file: [/llms.txt](/llms.txt), and the full version: [/llms-full.txt](/llms-full.txt). Regenerate both with \`bun scripts/build-llms.ts\`.

## For agents building content

- [Content authoring guide](${BLOB}/content/AUTHORING.md): the fixed procedure for writing lessons. Read this before authoring anything.
- [Build curriculum skill](${BLOB}/static/build-curriculum-skill.md): skill file with intake, modes (new track, continue track, deep-dive, exam, mini-game), JSON shapes, and done criteria.
- [Pack prompt](${BLOB}/static/prompts/build-stepwise-pack.md): paste-ready prompt that produces a \`stepwise-pack\` JSON reply.
- Content layout: \`content/{trackId}/track.json\`, \`content/{trackId}/modules/{moduleId}/module.json\`, \`content/{trackId}/modules/{moduleId}/lessons/{lessonId}.json\`. A new lesson id must be registered in its module.json or the checker never sees it.
- Verify any content change with \`bun run content:check\` before it ships; \`bun run content:import <reply.json>\` expands an AI reply pack into a content folder.
- Import flow on the site: \`/setup/build\` copies the prompt and accepts the AI reply through the importer; a validated reply saves into this browser's storage (IndexedDB) and is usable immediately, with no companion and no file written to disk. A zip download is offered only to put the files in a repo clone. Imported lessons live in that browser only; clearing site data removes them.

## Privacy model

- No accounts, no telemetry, no logs collected by design.
- Lesson code runs on the learner's machine (companion, local server, or exercise folder), never on the lesson host.
- Progress stays in the learner's browser unless they export the JSON file or sync it to their own companion.
- The companion is token-paired and origin-allowlisted; pairing tokens live in \`~/.config/stepwise/companion.json\` on the learner's machine and must never be shared.

## Licence

Stepwise is AGPL-3.0-or-later ([LICENSE](${BLOB}/LICENSE)). Dependency licences are in [THIRD-PARTY-LICENSES.md](${BLOB}/THIRD-PARTY-LICENSES.md).
`;

const FULL_SOURCES: Array<[string, string]> = [
  ["README.md", "README handbook (repo root)"],
  ["content/AUTHORING.md", "Content authoring guide"],
  ["static/build-curriculum-skill.md", "Build curriculum skill"],
  ["static/prompts/build-stepwise-pack.md", "Build a pack prompt"],
];

let full = `# Stepwise, full text for AI agents

> Complete text of the Stepwise handbook, authoring guide, curriculum skill, and pack prompt in one file. Generated by \`scripts/build-llms.ts\` (run \`bun scripts/build-llms.ts\` in a repo clone to regenerate). Counts below are computed from \`content/\` at generation time and are authoritative; the README section keeps its own dated count method. Start at \`/llms.txt\` for the short version with links.

## Catalog (generated)

${catalogTable}
`;

for (const [path, label] of FULL_SOURCES) {
  const text = await readFile(path, "utf8").catch(() => {
    console.error("build-llms: missing source " + path);
    process.exit(1);
  });
  full += `\n\n---\n\n# ${label}\n\nSource: \`${path}\` (${BLOB}/${path})\n\n---\n\n${text.trim()}\n`;
}

await writeFile("static/llms.txt", llmsTxt);
await writeFile("static/llms-full.txt", full);
console.log(
  `build-llms: ${tracks.length} tracks, ${totalModules} modules, ${totalLessons} lessons; ` +
    `llms.txt ${llmsTxt.length} chars, llms-full.txt ${full.length} chars`,
);

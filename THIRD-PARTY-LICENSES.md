# Third party licences

Stepwise licence list for direct dependencies and notable bundled code. Full licence texts are not pasted here. This file names each package, the installed version found on disk, and the SPDX licence id read from that package.

## Method

A Python script in `/tmp` read `package.json` in the repo root. It took every name in `dependencies` and `devDependencies` as a direct dependency. For each name it opened `node_modules/<name>/package.json` and read the `version` and `license` fields. Version below is the installed version read from `node_modules`. It can differ from the version range written in `package.json`. Licence below is the `license` field converted to a string when it was already a string. No licence text is copied into this file.

Count result for the 26 direct dependencies: 22 MIT, 2 Apache-2.0, 1 ISC, 1 OFL-1.1. Total 26. No direct dependency had a missing or unreadable licence field in `node_modules` at measurement time.

## Direct dependencies

### Runtime dependencies, from `dependencies` in `package.json`

| Package | Installed version | Licence SPDX id |
| --- | --- | --- |
| layerchart | 2.16.0 | MIT |
| motion-sv | 0.2.2 | MIT |
| runed | 0.38.0 | MIT |
| shiki | 4.6.1 | MIT |
| svelte-idb | 0.1.6 | MIT |
| valibot | 1.6.0 | MIT |

### Dev dependencies, from `devDependencies` in `package.json`

| Package | Installed version | Licence SPDX id |
| --- | --- | --- |
| @fontsource-variable/inter | 5.3.1 | OFL-1.1 |
| @internationalized/date | 3.12.4 | Apache-2.0 |
| @lucide/svelte | 1.91.0 | ISC |
| @sveltejs/adapter-auto | 8.0.1 | MIT |
| @sveltejs/kit | 3.5.2 | MIT |
| @sveltejs/vite-plugin-svelte | 7.3.3 | MIT |
| @tailwindcss/vite | 4.3.5 | MIT |
| @types/bun | 1.4.5 | MIT |
| @types/node | 26.6.12 | MIT |
| bits-ui | 2.24.1 | MIT |
| clsx | 2.1.1 | MIT |
| cn | 0.5.2 | MIT |
| shadcn-svelte | 1.8.2 | MIT |
| svelte | 5.60.2 | MIT |
| svelte-check | 4.7.9 | MIT |
| tailwind-variants | 3.3.1 | MIT |
| tailwindcss | 4.3.5 | MIT |
| tw-animate-css | 1.4.0 | MIT |
| typescript | 6.0.3 | Apache-2.0 |
| vite | 8.4.2 | MIT |

Counts check: runtime 6 MIT. Dev dependencies 16 MIT, 2 Apache-2.0, 1 ISC, 1 OFL-1.1. Combined direct total: 22 MIT, 2 Apache-2.0, 1 ISC, 1 OFL-1.1, total 26.

Notes on specific packages asked for by name:

- svelte-idb: 0.1.6, MIT. Used in `src/lib/progress/store.ts` for IndexedDB progress.
- shiki: 4.6.1, MIT. Used for code highlighting.
- bits-ui: installed 2.24.1, MIT. The range in `package.json` is `^2.20.0`. Bits UI primitives sit under the shadcn-svelte components in `src/lib/components/ui/`.
- motion-sv: 0.2.2, MIT. Used by the fancy components and by landing motion code.
- lucide: package name is `@lucide/svelte`, 1.91.0, ISC. Icons are imported in app code as `@lucide/svelte/icons/<name>`, for example in `src/lib/components/ui/accordion/accordion-trigger.svelte` and `src/lib/components/ui/sheet/sheet-content.svelte`.
- @fontsource-variable/inter: 5.3.1, OFL-1.1. This is the Inter variable font package. OFL-1.1 is the SIL Open Font License 1.1. The full licence text ships in this repo at `static/fonts/OFL-1.1.txt`, a byte identical copy of the `LICENSE` file in `node_modules/@fontsource-variable/inter/`.

## Notable bundled code

### SvelteKit scaffold output

This repo was scaffolded with the SvelteKit create flow, then built up in place. Scaffold shaped files that remain include `src/app.html` and `vite.config.ts`. There is no `LICENSE` file in the repo root at measurement time. No separate upstream licence file for the scaffold output was found copied into the repo root.

- `src/lib/assets/favicon.svg` and `static/favicon.svg` are the Stepwise pixel mark (the same 3x3 emerald grid as the navbar logo in `src/lib/components/landing/SiteNav.svelte`), drawn in this repo with no external asset. `static/apple-touch-icon.png` is rendered from that SVG.

Licence basis stated from installed packages: `@sveltejs/kit` 3.5.2 is MIT, `@sveltejs/adapter-auto` 8.0.1 is MIT, and `@sveltejs/vite-plugin-svelte` 7.3.3 is MIT, each from its `node_modules/<pkg>/package.json` licence field as listed in the direct table above. Treat scaffold output in this repo as project code built on those MIT packages. State any wider redistribution question to the owner.

### shadcn-svelte components installed by CLI

Components copied into this repo by the shadcn-svelte CLI, under `src/lib/components/ui/`:

| Folder | Files |
| --- | --- |
| `ui/accordion` | `accordion.svelte`, `accordion-content.svelte`, `accordion-item.svelte`, `accordion-trigger.svelte`, `index.ts` |
| `ui/button` | `button.svelte`, `index.ts` |
| `ui/navigation-menu` | `navigation-menu.svelte`, `navigation-menu-content.svelte`, `navigation-menu-indicator.svelte`, `navigation-menu-item.svelte`, `navigation-menu-link.svelte`, `navigation-menu-list.svelte`, `navigation-menu-trigger.svelte`, `navigation-menu-viewport.svelte`, `index.ts` |
| `ui/sheet` | `sheet.svelte`, `sheet-close.svelte`, `sheet-content.svelte`, `sheet-description.svelte`, `sheet-footer.svelte`, `sheet-header.svelte`, `sheet-overlay.svelte`, `sheet-portal.svelte`, `sheet-title.svelte`, `sheet-trigger.svelte`, `index.ts` |

Source and licence basis: `components.json` in the repo root names registry `https://shadcn-svelte.com/registry` and style `vega`. The installed upstream package `shadcn-svelte` 1.8.2 records licence MIT in `node_modules/shadcn-svelte/package.json`. A search of the installed component files under `src/lib/components/ui/` found no SPDX header, no copyright line, and no licence line in those files. So the MIT statement for these copied components rests on the upstream package licence field and the registry named in `components.json`, not on a header in the copied files. The primitive behaviour under accordion, navigation-menu, and sheet comes from `bits-ui`, MIT, listed above. Upstream copyright lines from https://raw.githubusercontent.com/huntabyte/shadcn-svelte/main/LICENSE.md, accessed 2026-12-12:

`Copyright (c) 2023 Hunter Johnston <https://github.com/huntabyte>`

`Copyright (c) 2023 CokaKoala <https://github.com/adriangonz97>`

`Copyright (c) 2023 shadcn`

### Fancy components under `src/lib/components/fancy/`

These five component groups were copied into the repo as project source from the sv-animations fancy components. No licence header is present in the installed files in this repo; the licence basis below is the upstream licence for the source they were copied from.

| Folder | Files |
| --- | --- |
| `fancy/pixelate-svg-filter` | `pixelate-svg-filter.svelte`, `index.ts` |
| `fancy/pixel-trail` | `pixel-trail.svelte`, `pixel-dot.svelte`, `index.ts` |
| `fancy/scramble-in` | `scramble-in.svelte`, `index.ts` |
| `fancy/text-highlighter` | `text-highlighter.svelte`, `index.ts` |
| `fancy/underline-animation` | `center-underline.svelte`, `comes-in-goes-out-underline.svelte`, `goes-out-comes-in-underline.svelte`, `index.ts` |

Licence: MIT. Copyright (c) 2026 Sikandar Bhide, per upstream LICENSE at https://raw.githubusercontent.com/SikandarJODD/animations/master/LICENSE accessed 2026-12-12. Source repo: https://github.com/SikandarJODD/animations. Site: https://sv-animations.vercel.app/fancy. The upstream site credits Daniel Petho as the original creator of the Fancy Components.

MIT permission notice, short form quoted from the upstream licence file:

> Copyright (c) 2026 Sikandar Bhide
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The runtime packages these files import are listed in the direct table and carry their own licences from `node_modules`: `motion-sv` 0.2.2 MIT, `runed` 0.38.0 MIT, and `clsx` 2.1.1 MIT. Those licences cover those packages. They do not by themselves licence the fancy component source copied into this repo; the MIT licence and notice above, from the upstream source, govern that copied code as received.

## What this file does not cover

Transitive dependencies below the 26 direct packages are not listed here. Only direct dependencies from `package.json` were measured, plus the bundled code named above. Toolchain programs that run lesson code on a learner machine, Dart, Go, Rust and Cargo, Python, and Bun itself, are external tools installed by the user. They are not bundled in this repo and are not listed here. Lesson content in `content/` is project content, not third party code, and is not listed here.
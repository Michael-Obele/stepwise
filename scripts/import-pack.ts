import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
	resolveImport,
	type PasteCatalog,
	type PasteCatalogModuleFile,
	type PasteCatalogTrackFile
} from '../src/lib/content/pack';
import { writeTargetEscapesRoot } from '../src/lib/content/pathSafety';

const args = process.argv.slice(2).filter((a) => a !== '--');
const replyPath = args[0];
const contentRoot = args[1] ?? './content';

function fail(message: string): never {
	console.error('content:import: ' + message);
	process.exit(1);
}

async function readJsonObject(path: string): Promise<Record<string, unknown>> {
	const raw = JSON.parse(await readFile(path, 'utf8')) as unknown;
	return typeof raw === 'object' && raw !== null && !Array.isArray(raw)
		? (raw as Record<string, unknown>)
		: {};
}

async function loadCatalog(root: string): Promise<PasteCatalog> {
	const catalog: PasteCatalog = { lessons: [], modules: [], tracks: [] };
	let entries;
	try {
		entries = await readdir(root, { withFileTypes: true });
	} catch {
		return catalog;
	}
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const trackId = entry.name;
		let trackRaw: Record<string, unknown>;
		try {
			trackRaw = await readJsonObject(join(root, trackId, 'track.json'));
		} catch {
			continue;
		}
		const moduleIds = Array.isArray(trackRaw.modules)
			? trackRaw.modules.filter((x): x is string => typeof x === 'string')
			: [];
		const trackFile = {
			...trackRaw,
			schema: 1,
			id: trackId,
			title: typeof trackRaw.title === 'string' ? trackRaw.title : trackId,
			languageVersion: typeof trackRaw.languageVersion === 'string' ? trackRaw.languageVersion : '',
			profile: typeof trackRaw.profile === 'string' ? trackRaw.profile : '',
			modules: moduleIds
		} as PasteCatalogTrackFile;
		catalog.tracks.push({ trackId, moduleIds, trackFile });
		for (const moduleId of moduleIds) {
			let moduleRaw: Record<string, unknown>;
			try {
				moduleRaw = await readJsonObject(join(root, trackId, 'modules', moduleId, 'module.json'));
			} catch {
				continue;
			}
			const concepts = Array.isArray(moduleRaw.concepts)
				? moduleRaw.concepts.filter(
						(c): c is PasteCatalogModuleFile['concepts'][number] =>
							typeof c === 'object' && c !== null && typeof (c as { id?: unknown }).id === 'string'
					)
				: [];
			const lessonIds = Array.isArray(moduleRaw.lessons)
				? moduleRaw.lessons.filter((x): x is string => typeof x === 'string')
				: [];
			const moduleFile = {
				...moduleRaw,
				schema: 1,
				id: moduleId,
				title: typeof moduleRaw.title === 'string' ? moduleRaw.title : moduleId,
				outcome: typeof moduleRaw.outcome === 'string' ? moduleRaw.outcome : '',
				concepts,
				lessons: lessonIds
			} as PasteCatalogModuleFile;
			catalog.modules.push({
				trackId,
				moduleId,
				conceptIds: concepts.map((c) => c.id),
				lessonIds,
				module: moduleFile
			});
			for (const lessonId of lessonIds) {
				try {
					const lessonRaw = await readJsonObject(
						join(root, trackId, 'modules', moduleId, 'lessons', lessonId + '.json')
					);
					catalog.lessons.push({
						trackId,
						moduleId,
						lessonId,
						conceptId: typeof lessonRaw.concept === 'string' ? lessonRaw.concept : ''
					});
				} catch {
					// Unreadable lesson files are ignored like the app loader.
				}
			}
		}
	}
	return catalog;
}

if (!replyPath) {
	fail('usage: bun run content:import <reply.json> [contentRoot] (contentRoot defaults to ./content)');
}

let text: string;
try {
	text = await readFile(replyPath, 'utf8');
} catch (err) {
	fail('cannot read reply file "' + replyPath + '": ' + (err instanceof Error ? err.message : String(err)));
}

const targetDir = resolve(contentRoot);
const catalog = await loadCatalog(targetDir);
const result = resolveImport(text, catalog);
if (!result.ok) {
	fail(result.error);
}

for (const file of result.files) {
	const target = join(targetDir, file.path);
	try {
		await mkdir(dirname(target), { recursive: true });
		const rootReal = await realpath(targetDir);
		// F3: refuse when the parent realpath escapes the content root, the
		// target file is a symlink, or its final realpath escapes the root.
		if (await writeTargetEscapesRoot(rootReal, target)) {
			fail('cannot write "' + target + '": target is a symlink or path escapes the content root through a symlink');
		}
		await writeFile(target, file.content, 'utf8');
	} catch (err) {
		fail('cannot write "' + target + '": ' + (err instanceof Error ? err.message : String(err)));
	}
	console.log(file.path);
}
console.log('targetDir: ' + targetDir);
console.log('Wrote ' + result.files.length + ' files to ' + targetDir);

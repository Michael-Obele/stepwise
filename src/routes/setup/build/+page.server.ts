import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { getModule, listTracks } from '../../../lib/content/load.server';
import type { TreeViewElement } from '../../../lib/components/magic/file-tree/index.js';

type PackTreeFile = { name: string; id: string };
type PackTreeModule = {
	folder: string;
	id: string;
	moduleFile: PackTreeFile | null;
	lessonsFolder: PackTreeFile | null;
	lessons: PackTreeFile[];
};
type PackTree = {
	trackId: string;
	trackFile: PackTreeFile | null;
	modules: PackTreeModule[];
	moduleTotal: number;
	lessonTotal: number | null;
	elements: TreeViewElement[];
	expandedIds: string[];
};

export const load = async () => {
	const tracks = await listTracks();
	const packTracks: Array<{
		id: string;
		title: string;
		modules: Array<{ id: string; title: string }>;
	}> = [];
	for (const track of tracks) {
		const modules: Array<{ id: string; title: string }> = [];
		for (const moduleId of track.modules) {
			try {
				const mod = await getModule(track.id, moduleId);
				modules.push({ id: mod.id, title: mod.title });
			} catch {
				// Module listed in track.json but missing on disk; skip its link.
			}
		}
		packTracks.push({ id: track.id, title: track.title, modules });
	}

	// Real content tree for the setup page file tree: built from the
	// filesystem at load, not invented. First catalog track only, first 4
	// module folders of that track, and first 4 lessons under the first
	// module. Every name/id below comes from a readdir entry.
	let packTree: PackTree | null = null;
	const trackId = packTracks[0]?.id;
	if (trackId) {
		try {
			const contentRoot = join(process.cwd(), 'content');
			const trackPath = join(contentRoot, trackId);
			const trackEntries = await readdir(trackPath, { withFileTypes: true });
			const trackFile = trackEntries.some((e) => e.isFile() && e.name === 'track.json')
				? { name: 'track.json', id: `content/${trackId}/track.json` }
				: null;
			const modulesPath = join(trackPath, 'modules');
			const allModuleFolders = (await readdir(modulesPath, { withFileTypes: true }))
				.filter((e) => e.isDirectory())
				.map((e) => e.name)
				.sort();
			const moduleTotal = allModuleFolders.length;
			const moduleFolders = allModuleFolders.slice(0, 4);
			let lessonTotal: number | null = null;
			const modules: PackTreeModule[] = [];
			for (let i = 0; i < moduleFolders.length; i++) {
				const folder = moduleFolders[i];
				const moduleId = `content/${trackId}/modules/${folder}`;
				const entries = await readdir(join(modulesPath, folder), { withFileTypes: true });
				const moduleFile = entries.some((e) => e.isFile() && e.name === 'module.json')
					? { name: 'module.json', id: `${moduleId}/module.json` }
					: null;
				let lessonsFolder: PackTreeFile | null = null;
				let lessons: PackTreeFile[] = [];
				if (i === 0 && entries.some((e) => e.isDirectory() && e.name === 'lessons')) {
					lessonsFolder = { name: 'lessons', id: `${moduleId}/lessons` };
					const allLessonNames = (await readdir(join(modulesPath, folder, 'lessons'), { withFileTypes: true }))
						.filter((e) => e.isFile())
						.map((e) => e.name)
						.sort();
					lessonTotal = allLessonNames.length;
					const lessonNames = allLessonNames.slice(0, 4);
					lessons = lessonNames.map((name) => ({ name, id: `${moduleId}/lessons/${name}` }));
				}
				modules.push({ folder, id: moduleId, moduleFile, lessonsFolder, lessons });
			}
			const elements: TreeViewElement[] = [
				{
					id: 'content',
					name: 'content',
					children: [
						{
							id: `content/${trackId}`,
							name: trackId,
							children: [
								...(trackFile ? [trackFile] : []),
								{
									id: `content/${trackId}/modules`,
									name: 'modules',
									children: modules.map((m) => ({
										id: m.id,
										name: m.folder,
										children: [
											...(m.moduleFile ? [m.moduleFile] : []),
											...(m.lessonsFolder
												? [{ id: m.lessonsFolder.id, name: m.lessonsFolder.name, children: m.lessons }]
												: [])
										],
									})),
								},
							],
						},
					],
				},
			];
			const expandedIds = ['content', `content/${trackId}`, `content/${trackId}/modules`];
			packTree = { trackId, trackFile, modules, moduleTotal, lessonTotal, elements, expandedIds };
		} catch {
			// Content folder unreadable; the setup page renders without the tree.
			packTree = null;
		}
	}
	return { packTracks, packTree };
};

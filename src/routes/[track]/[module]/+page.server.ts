import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { error } from '@sveltejs/kit';
import { assertValidId, getModule, getTrack, getTrackCatalog } from '../../../lib/content/load.server';
import type { PageServerLoad } from './$types';

// Mirror the learn loader: a module file that exists but fails to
// load/parse is a data problem (500), not a missing module (404).
async function moduleFileExists(trackId: string, moduleId: string): Promise<boolean> {
	try {
		assertValidId(trackId, 'track');
		assertValidId(moduleId, 'module');
		await access(join(process.cwd(), 'content', trackId, 'modules', moduleId, 'module.json'));
		return true;
	} catch {
		return false;
	}
}

export const load: PageServerLoad = async ({ params }) => {
	try {
		const track = await getTrack(params.track);
		const mod = await getModule(params.track, params.module);
		const catalog = await getTrackCatalog(params.track);
		const lessonMetas = catalog.lessons.filter((l) => l.moduleId === mod.id);
		return { track, mod, lessonMetas, concepts: catalog.concepts, allLessons: catalog.lessons };
	} catch {
		if (await moduleFileExists(params.track, params.module)) {
			error(500, 'This module exists, but its data could not be loaded. Run bun run content:check in a local copy to find the problem.');
		}
		error(404, 'Module not found');
	}
};

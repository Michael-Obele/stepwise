import { error } from '@sveltejs/kit';
import { getModule, getTrack, getTrackCatalog } from '../../../lib/content/load.server';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	try {
		const track = await getTrack(params.track);
		const mod = await getModule(params.track, params.module);
		const catalog = await getTrackCatalog(params.track);
		const lessonMetas = catalog.lessons.filter((l) => l.moduleId === mod.id);
		return { track, mod, lessonMetas, concepts: catalog.concepts, allLessons: catalog.lessons };
	} catch {
		error(404, 'Module not found');
	}
};

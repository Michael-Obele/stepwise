import { error } from '@sveltejs/kit';
import { getLesson } from '../../../../lib/content/load.server';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	try {
		const { lesson, module: mod } = await getLesson(params.track, params.lesson);
		return { lesson, moduleTitle: mod.title, trackId: params.track };
	} catch {
		error(404, 'Lesson not found');
	}
};

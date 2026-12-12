import { error } from '@sveltejs/kit';
import { getConceptData, getTrackCatalog } from '../../../../lib/content/load.server';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	try {
		const { track, concept, lessons } = await getConceptData(params.track, params.concept);
		const catalog = await getTrackCatalog(params.track);
		const conceptTitles: Record<string, string> = Object.fromEntries(catalog.concepts.map((c) => [c.conceptId, c.title]));
		return {
			track,
			concept,
			conceptTitles,
			lessons: lessons.map(({ lesson, module: mod }) => ({
				trackId: track.id,
				lessonId: lesson.id,
				title: lesson.title,
				minutes: lesson.minutes,
				moduleTitle: mod.title,
				recapBullets:
					lesson.steps.find((s) => s.type === 'recap')?.type === 'recap'
						? (lesson.steps.find((s) => s.type === 'recap') as { bullets: string[] }).bullets
						: [],
				sources: lesson.sources,
			}))
		};
	} catch {
		error(404, 'Concept not found');
	}
};

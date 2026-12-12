import { getTrackCatalog, listTracks } from '../../lib/content/load.server';
import type { ConceptMeta, LessonMeta } from '../../lib/content/load.server';
import type { Module } from '../../lib/content/types';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const tracks = await listTracks();
	const catalogLessons: LessonMeta[] = [];
	const catalogConcepts: ConceptMeta[] = [];
	const modulesByTrack: Record<string, Module[]> = {};
	for (const track of tracks) {
		const catalog = await getTrackCatalog(track.id);
		catalogLessons.push(...catalog.lessons);
		modulesByTrack[track.id] = catalog.modules;
		const seen = new Set<string>();
		for (const c of catalog.concepts) {
			const key = c.trackId + '/' + c.conceptId;
			if (!seen.has(key)) {
				seen.add(key);
				catalogConcepts.push(c);
			}
		}
	}
	return { tracks, catalogLessons, catalogConcepts, modulesByTrack };
};

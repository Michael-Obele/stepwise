import { getTrackCatalog, listTracks } from '#lib/content/load.server';
import type { ConceptMeta, LessonMeta } from '#lib/content/load.server';
import type { Module, Track } from '#lib/content/types';
import type { PageServerLoad } from './$types';

export interface LessonListTrack {
	track: Track;
	modules: Module[];
	lessons: LessonMeta[];
	concepts: ConceptMeta[];
	readme?: string | null;
	error: string | null;
}

// Read straight from the content folder on every request so tracks and
// lessons imported while the app is running show up here immediately.
export const load: PageServerLoad = async () => {
	const tracks = await listTracks();
	const items: LessonListTrack[] = [];
	for (const track of tracks) {
		try {
			const catalog = await getTrackCatalog(track.id);
			items.push({
				track: catalog.track,
				modules: catalog.modules,
				lessons: catalog.lessons,
				concepts: catalog.concepts,
				readme: catalog.readme,
				error: null
			});
		} catch (err) {
			items.push({
				track,
				modules: [],
				lessons: [],
				concepts: [],
				readme: null,
				error: err instanceof Error ? err.message : String(err)
			});
		}
	}
	return { tracks: items };
};

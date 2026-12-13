import { getTrackCatalog, listTracks } from '../../lib/content/load.server';
import { getCurriculumStats } from '../../lib/content/stats.server';
import type { ConceptMeta, LessonMeta } from '../../lib/content/load.server';
import { highlightCode } from '../../lib/content/highlight.server';
import { DEMO_CODE, DEMO_LANG } from '../../lib/components/landing/demoCode';

export const load = async () => {
	const tracks = await listTracks();
	const catalogLessons: LessonMeta[] = [];
	const catalogConcepts: ConceptMeta[] = [];
	for (const track of tracks) {
		const catalog = await getTrackCatalog(track.id);
		catalogLessons.push(...catalog.lessons);
		const seen = new Set<string>();
		for (const c of catalog.concepts) {
			const key = c.trackId + '/' + c.conceptId;
			if (!seen.has(key)) {
				seen.add(key);
				catalogConcepts.push(c);
			}
		}
	}
	const { stepMix, minutesByTrack } = await getCurriculumStats();
	const demoHighlightedCode = await highlightCode(DEMO_CODE, DEMO_LANG);
	return { tracks, catalogLessons, catalogConcepts, demoHighlightedCode, stepMix, minutesByTrack };
};

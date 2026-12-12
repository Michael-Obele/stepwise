import { access, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { error } from '@sveltejs/kit';
import { assertValidId, getConceptData, getTrackCatalog } from '../../../../lib/content/load.server';
import type { PageServerLoad } from './$types';

// Mirror the learn loader: track files that exist but fail to load/parse
// are a data problem (500), not a missing concept (404). A bogus concept
// id in a real track still fails with "concept not found" and stays 404.
async function trackDataExists(trackId: string): Promise<boolean> {
	try {
		assertValidId(trackId, 'track');
		const trackDir = join(process.cwd(), 'content', trackId);
		try {
			await access(join(trackDir, 'track.json'));
			return true;
		} catch {
			// Fall through to the modules scan.
		}
		try {
			const modules = await readdir(join(trackDir, 'modules'));
			return modules.length > 0;
		} catch {
			return false;
		}
	} catch {
		return false;
	}
}

export const load: PageServerLoad = async ({ params }) => {
	try {
		const { track, concept, lessons } = await getConceptData(params.track, params.concept);
		const catalog = await getTrackCatalog(params.track);
		const conceptTitles: Record<string, string> = Object.fromEntries(catalog.concepts.map((c) => [c.conceptId, c.title]));
		return {
			track,
			concept,
			conceptTitles,
			allLessons: catalog.lessons,
			lessons: lessons.map(({ lesson, module: mod }) => ({
				trackId: track.id,
				lessonId: lesson.id,
				conceptId: lesson.concept,
				prerequisites: lesson.prerequisites,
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
	} catch (err) {
		const message = err instanceof Error ? err.message : '';
		if (!message.includes('concept not found') && (await trackDataExists(params.track))) {
			error(500, 'This concept exists, but its data could not be loaded. Run bun run content:check in a local copy to find the problem.');
		}
		error(404, 'Concept not found');
	}
};

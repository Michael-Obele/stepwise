import { access, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { error } from '@sveltejs/kit';
import { assertValidId, getTrackCatalog } from '../../lib/content/load.server';
import type { PageServerLoad } from './$types';

// Mirror the learn loader: files that exist but fail to load/parse are a
// data problem (500), not a missing track (404). Existence is checked on
// the filesystem, so it works when track or module JSON is the corrupt part.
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
		const catalog = await getTrackCatalog(params.track);
		return catalog;
	} catch {
		if (await trackDataExists(params.track)) {
			error(500, 'This track exists, but its data could not be loaded. Run bun run content:check in a local copy to find the problem.');
		}
		error(404, 'Track not found');
	}
};

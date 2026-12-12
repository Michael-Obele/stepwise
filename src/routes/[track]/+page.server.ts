import { error } from '@sveltejs/kit';
import { getTrackCatalog } from '../../lib/content/load.server';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	try {
		const catalog = await getTrackCatalog(params.track);
		return catalog;
	} catch {
		error(404, 'Track not found');
	}
};

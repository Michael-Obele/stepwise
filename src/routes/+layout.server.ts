import { listTracks } from '../lib/content/load.server';
import type { LayoutServerLoad } from './$types';

// Cheap layout load: listTracks reads only the track.json files (one per
// track folder). SiteNav also works with an empty list, so this stays
// optional for routes that do not need the Tracks group.
export const load: LayoutServerLoad = async () => {
	const tracks = await listTracks();
	return { navTracks: tracks.map((t) => ({ id: t.id, title: t.title })) };
};

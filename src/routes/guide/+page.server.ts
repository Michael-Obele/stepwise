import { getModule, listTracks } from '../../lib/content/load.server';

export const load = async () => {
	const tracks = await listTracks();
	const packTracks: Array<{
		id: string;
		title: string;
		modules: Array<{ id: string; title: string }>;
	}> = [];
	for (const track of tracks) {
		const modules: Array<{ id: string; title: string }> = [];
		for (const moduleId of track.modules) {
			try {
				const mod = await getModule(track.id, moduleId);
				modules.push({ id: mod.id, title: mod.title });
			} catch {
				// Module listed in track.json but missing on disk; skip its link.
			}
		}
		packTracks.push({ id: track.id, title: track.title, modules });
	}
	return { packTracks };
};

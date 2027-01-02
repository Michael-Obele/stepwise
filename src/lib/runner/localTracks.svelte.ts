import { buildCompanionCatalog } from './contentSync';
import type { Track } from '#lib/content/types';

export interface NavTrack {
	id: string;
	title: string;
}

export const localTrackState = $state({ tracks: [] as NavTrack[] });

let refreshSeq = 0;

export async function refreshLocalTracks(
	knownTracks: NavTrack[] = [],
): Promise<NavTrack[]> {
	const seq = ++refreshSeq;
	try {
		const seeds: Track[] = knownTracks.map((track) => ({
			schema: 1,
			id: track.id,
			title: track.title,
			languageVersion: '',
			profile: 'none',
			modules: [],
		}));
		const catalog = await buildCompanionCatalog(seeds);
		if (seq === refreshSeq) {
			localTrackState.tracks = catalog.map((entry) => ({
				id: entry.track.id,
				title: entry.track.title,
			}));
		}
	} catch {
		// Keep the last good list on a transient read failure.
	}
	return localTrackState.tracks;
}

export function mergeNavTracks(serverTracks: NavTrack[]): NavTrack[] {
	const seen = serverTracks.map((track) => track.id);
	return [
		...serverTracks,
		...localTrackState.tracks.filter((track) => !seen.includes(track.id)),
	];
}

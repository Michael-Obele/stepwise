import { getTrackCatalog, listAllLessons, listTracks } from '../lib/content/load.server';
import type { ConceptMeta, LessonMeta } from '../lib/content/load.server';
import { highlightCode } from '../lib/content/highlight.server';
import { DEMO_CODE, DEMO_LANG } from '../lib/components/landing/demoCode';

// Step-type groups for the homepage "What steps are made of" chart. The 15
// step types in content/types.ts are grouped into plain words:
//   Read       say, showCode
//   Predict    predict
//   Do         fill, edit, parsons, order, run
//   Check      quiz, recall
//   Map it out match, trace, spotbug, diagram
//   Finish     recap
// Diagram sits in "Map it out" (tracing a visual), not Finish, so the group
// stays visible: match/trace/spotbug alone total 0 to 3 steps per track.
// A future unmapped type falls back to Read so step totals stay exact.
const STEP_GROUPS = {
	read: ['say', 'showCode'],
	predict: ['predict'],
	do: ['fill', 'edit', 'parsons', 'order', 'run'],
	check: ['quiz', 'recall'],
	map: ['match', 'trace', 'spotbug', 'diagram'],
	finish: ['recap'],
} as const;
type StepGroupKey = keyof typeof STEP_GROUPS;
const STEP_GROUP_BY_TYPE: Record<string, StepGroupKey> = Object.fromEntries(
	Object.entries(STEP_GROUPS).flatMap(([group, types]) =>
		types.map((type) => [type, group as StepGroupKey]),
	),
);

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
	// Step mix per track, counted over the same lesson files listAllLessons
	// reads. Counts are exact: every step in every lesson lands in one group.
	const stepMix = tracks.map((track) => ({
		trackId: track.id,
		track: track.title,
		read: 0,
		predict: 0,
		do: 0,
		check: 0,
		map: 0,
		finish: 0,
		total: 0,
	}));
	const stepMixByTrack = new Map(stepMix.map((row) => [row.trackId, row]));
	for (const { track, lesson } of await listAllLessons()) {
		const row = stepMixByTrack.get(track.id);
		if (!row) continue;
		for (const step of lesson.steps) {
			const group = STEP_GROUP_BY_TYPE[step.type] ?? 'read';
			row[group] += 1;
			row.total += 1;
		}
	}
	const demoHighlightedCode = await highlightCode(DEMO_CODE, DEMO_LANG);
	return { tracks, catalogLessons, catalogConcepts, demoHighlightedCode, stepMix };
};

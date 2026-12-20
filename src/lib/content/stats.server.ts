import { listAllLessons, listTracks } from './load.server';

// Shared curriculum aggregation for the landing and about loads. Step
// groups and counting are unchanged from the original homepage load:
// every step in every lesson lands in one group, so totals stay exact.
//
// Step-type groups for the step mix chart. The 18 step types in
// content/types.ts are grouped into plain words:
//   Read       say, showCode
//   Predict    predict
//   Do         fill, edit, parsons, order, run
//   Check      quiz, recall
//   Map it out match, trace, spotbug, diagram, labelDiagram, diagramSpotbug, stageOrder
//   Finish     recap
// Diagram sits in "Map it out" (tracing a visual), not Finish, so the group
// stays visible: match/trace/spotbug alone total 0 to 3 steps per track.
// A future unmapped type falls back to Read so step totals stay exact.
const STEP_GROUPS = {
	read: ['say', 'showCode'],
	predict: ['predict'],
	do: ['fill', 'edit', 'parsons', 'order', 'run'],
	check: ['quiz', 'recall'],
	map: ['match', 'trace', 'spotbug', 'diagram', 'labelDiagram', 'diagramSpotbug', 'stageOrder'],
	finish: ['recap'],
} as const;
type StepGroupKey = keyof typeof STEP_GROUPS;
const STEP_GROUP_BY_TYPE: Record<string, StepGroupKey> = Object.fromEntries(
	Object.entries(STEP_GROUPS).flatMap(([group, types]) =>
		types.map((type) => [type, group as StepGroupKey]),
	),
);

export interface StepMixRow {
	trackId: string;
	track: string;
	read: number;
	predict: number;
	do: number;
	check: number;
	map: number;
	finish: number;
	total: number;
}

export interface TrackMinutesRow {
	trackId: string;
	track: string;
	totalMinutes: number;
	minutesByModule: Record<string, number>;
}

// Step mix per track and summed lesson.minutes per track module, counted
// over the same lesson files listAllLessons reads. Minutes are keyed by
// moduleId; callers order modules by track.modules and append any
// unknown moduleId, sorted.
export async function getCurriculumStats(): Promise<{
	stepMix: StepMixRow[];
	minutesByTrack: TrackMinutesRow[];
}> {
	const tracks = await listTracks();
	const stepMix: StepMixRow[] = tracks.map((track) => ({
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
	const minutesByTrack: TrackMinutesRow[] = tracks.map((track) => ({
		trackId: track.id,
		track: track.title,
		totalMinutes: 0,
		minutesByModule: {},
	}));
	const minutesByTrackMap = new Map(minutesByTrack.map((row) => [row.trackId, row]));
	for (const { track, module: mod, lesson } of await listAllLessons(tracks)) {
		const row = stepMixByTrack.get(track.id);
		if (!row) continue;
		for (const step of lesson.steps) {
			const group = STEP_GROUP_BY_TYPE[step.type] ?? 'read';
			row[group] += 1;
			row.total += 1;
		}
		const minutesRow = minutesByTrackMap.get(track.id);
		if (minutesRow) {
			minutesRow.minutesByModule[mod.id] = (minutesRow.minutesByModule[mod.id] ?? 0) + lesson.minutes;
			minutesRow.totalMinutes += lesson.minutes;
		}
	}
	return { stepMix, minutesByTrack };
}

// Compact, read-only catalog overview appended to the copied prompt when
// the learner picks a track on /setup/build. The external AI cannot see
// this copy's content/ tree, so without this it guesses concept ids,
// duplicates lessons, and chains prerequisites to nothing. Structural
// types only: the page server data (tracks, modulesByTrack,
// catalogLessons) satisfies them without importing server modules here.

export interface OverviewTrack {
	id: string;
	title: string;
	profile: string;
	languageVersion: string;
	modules: string[];
}

export interface OverviewConcept {
	id: string;
	title: string;
	prerequisites: string[];
}

export interface OverviewModule {
	id: string;
	title: string;
	outcome: string;
	concepts: OverviewConcept[];
}

export interface OverviewLesson {
	trackId: string;
	moduleId: string;
	lessonId: string;
	title: string;
	minutes: number;
	conceptId: string;
	prerequisites: string[];
}

export const NEW_TRACK_SELECTION = '__new__';

export function trackLessonCount(trackId: string, lessons: OverviewLesson[]): number {
	return lessons.filter((l) => l.trackId === trackId).length;
}

function requiresList(prerequisites: string[]): string {
	return prerequisites.length > 0 ? prerequisites.join(', ') : 'none';
}

export function buildCatalogOverview(
	selection: string,
	tracks: OverviewTrack[],
	modulesByTrack: Record<string, OverviewModule[]>,
	catalogLessons: OverviewLesson[]
): string {
	if (!selection) return '';
	const selected = tracks.find((t) => t.id === selection) ?? null;
	const others = tracks
		.filter((t) => t.id !== selection)
		.map((t) => t.id + ' — ' + trackLessonCount(t.id, catalogLessons) + ' lessons');
	const lines: string[] = [
		'---',
		'MY STEPWISE CATALOG (added by Stepwise when this prompt was copied; treat as ground truth, read-only)'
	];
	if (selection === NEW_TRACK_SELECTION || !selected) {
		lines.push(
			'Selected track: a NEW language that is not in Stepwise yet. There are no existing lessons in it to continue from.',
			others.length > 0
				? 'Other tracks in this copy (structure and voice examples only): ' + others.join('; ') + '.'
				: 'No other tracks in this copy yet.'
		);
		return lines.join('\n');
	}
	lines.push(
		'Selected track: ' + selected.id + ' (' + selected.title + '; profile ' + selected.profile + '; ' + selected.languageVersion + ')'
	);
	if (others.length > 0) lines.push('Other tracks in this copy: ' + others.join('; ') + '.');
	for (const mod of modulesByTrack[selected.id] ?? []) {
		lines.push('', 'Module ' + mod.id + ': ' + mod.title, 'Outcome: ' + mod.outcome, 'Concepts (reuse these ids exactly):');
		for (const c of mod.concepts) {
			lines.push('- ' + c.id + ': ' + c.title + ' (prerequisites: ' + requiresList(c.prerequisites) + ')');
		}
		const lessons = catalogLessons.filter((l) => l.trackId === selected.id && l.moduleId === mod.id);
		lines.push('Lessons in teaching order:');
		if (lessons.length === 0) lines.push('- (none yet)');
		lessons.forEach((l, i) => {
			lines.push(
				(i + 1) + '. ' + l.lessonId + ' — ' + l.title + ' [concept: ' + l.conceptId + '; ~' + l.minutes + ' min; requires: ' + requiresList(l.prerequisites) + ']'
			);
		});
	}
	lines.push(
		'',
		'Continue from these listings: chain new prerequisites to the concept ids above, never reuse a lesson id or repeat a listed lesson, and place a deep dive after the last lesson of its concept.'
	);
	return lines.join('\n');
}

import type { ConceptMeta, LessonMeta } from '#lib/content/load.server';
import type { Module } from '#lib/content/types';
import type { LessonListTrack } from './+page.server';

export interface LessonSearchMatch {
	lesson: LessonMeta;
	module: Module;
	concept: ConceptMeta | null;
}

export interface LessonSearchModule {
	module: Module;
	matches: LessonSearchMatch[];
}

export interface LessonSearchTrack {
	track: LessonListTrack;
	modules: LessonSearchModule[];
	count: number;
}

export function normalizeSearch(query: string): string {
	return query.trim().toLowerCase();
}

function includesQuery(values: Array<string | null | undefined>, query: string): boolean {
	return values.some((value) => (value ?? '').toLowerCase().includes(query));
}

// Case-insensitive substring search over every field a learner might remember:
// track title/id, module title/outcome, lesson title/id and concept title.
// A track or module hit includes all of its lessons; an empty query returns [].
export function searchLessons(tracks: LessonListTrack[], query: string): LessonSearchTrack[] {
	const needle = normalizeSearch(query);
	if (!needle) return [];
	const results: LessonSearchTrack[] = [];
	for (const item of tracks) {
		const trackMatches = includesQuery([item.track.title, item.track.id], needle);
		const modules: LessonSearchModule[] = [];
		for (const mod of item.modules) {
			const moduleMatches = includesQuery([mod.title, mod.outcome], needle);
			const matches: LessonSearchMatch[] = [];
			for (const lesson of item.lessons) {
				if (lesson.moduleId !== mod.id) continue;
				const concept = item.concepts.find((c) => c.conceptId === lesson.conceptId) ?? null;
				if (
					trackMatches ||
					moduleMatches ||
					includesQuery([lesson.title, lesson.lessonId, lesson.conceptId, concept?.title], needle)
				) {
					matches.push({ lesson, module: mod, concept });
				}
			}
			if (matches.length > 0) modules.push({ module: mod, matches });
		}
		const count = modules.reduce((sum, group) => sum + group.matches.length, 0);
		if (count > 0) results.push({ track: item, modules, count });
	}
	return results;
}

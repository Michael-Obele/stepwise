import type { AnswerRecord, FinishedRecord } from './exportImport';

function lessonKey(trackId: string, lessonId: string): string {
	return trackId + '/' + lessonId;
}

export interface LessonForProgress {
	trackId: string;
	lessonId: string;
	conceptId: string;
	prerequisites: string[];
}

export function finishedConceptIds(
	lessons: LessonForProgress[],
	finishedKeys: Set<string>,
): Set<string> {
	const out = new Set<string>();
	for (const lesson of lessons) {
		if (finishedKeys.has(lessonKey(lesson.trackId, lesson.lessonId))) out.add(lesson.conceptId);
	}
	return out;
}

export function missingPrerequisites(
	lesson: LessonForProgress,
	finishedConcepts: Set<string>,
): string[] {
	return lesson.prerequisites.filter((p) => !finishedConcepts.has(p));
}

export function activityByLesson(
	finished: FinishedRecord[],
	answers: AnswerRecord[],
): Map<string, number> {
	const out = new Map<string, number>();
	const bump = (key: string, iso: string) => {
		const t = Date.parse(iso);
		if (Number.isNaN(t)) return;
		const cur = out.get(key);
		if (cur === undefined || t > cur) out.set(key, t);
	};
	for (const f of finished) bump(f.id, f.finishedAt);
	for (const a of answers) {
		const sep = a.id.lastIndexOf('#');
		if (sep > 0) bump(a.id.slice(0, sep), a.updatedAt);
	}
	return out;
}

export function pickContinueLesson<T extends LessonForProgress>(
	orderedLessons: T[],
	finishedKeys: Set<string>,
	activity: Map<string, number>,
): T | undefined {
	const finishedConcepts = finishedConceptIds(orderedLessons, finishedKeys);
	const isCandidate = (lesson: T) => {
		const key = lessonKey(lesson.trackId, lesson.lessonId);
		return !finishedKeys.has(key) && missingPrerequisites(lesson, finishedConcepts).length === 0;
	};
	let best: T | undefined;
	let bestActivity = -1;
	for (const lesson of orderedLessons) {
		if (!isCandidate(lesson)) continue;
		const a = activity.get(lessonKey(lesson.trackId, lesson.lessonId));
		if (a !== undefined && a > bestActivity) {
			best = lesson;
			bestActivity = a;
		}
	}
	if (best) return best;
	return orderedLessons.find((l) => isCandidate(l));
}

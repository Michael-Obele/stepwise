import type { AnswerRecord, FinishedRecord } from './exportImport';

export type ExamResume =
	| { action: 'fresh'; remainingSeconds: number }
	| { action: 'resume'; remainingSeconds: number }
	| { action: 'expired' };

/**
 * Pure exam-deadline resume decision (no browser deps, unit-testable).
 * - No restored deadline: a fresh exam with the full limit.
 * - Deadline still in the future: resume with the time left, rounded up.
 * - Deadline at or before now: expired; the caller auto-submits instead of
 *   silently granting a fresh timer.
 */
export function examResume(
	restoredDeadlineEpochMs: number | null,
	now: number,
	limitSeconds: number,
): ExamResume {
	if (restoredDeadlineEpochMs === null) {
		return { action: 'fresh', remainingSeconds: Math.max(0, limitSeconds) };
	}
	if (restoredDeadlineEpochMs <= now) {
		return { action: 'expired' };
	}
	// Clamp to the limit: a far-future (corrupt or tampered) restored deadline
	// must not grant more time than a fresh exam.
	return { action: 'resume', remainingSeconds: Math.max(0, Math.min(Math.max(0, limitSeconds), Math.ceil((restoredDeadlineEpochMs - now) / 1000))) };
}

export function lessonKey(trackId: string, lessonId: string): string {
	return trackId + '/' + lessonId;
}

export function conceptKey(trackId: string, conceptId: string): string {
	return trackId + '/' + conceptId;
}

export interface LessonForProgress {
	trackId: string;
	lessonId: string;
	conceptId: string;
	prerequisites: string[];
}

// L3: concept identity is track-scoped. Two tracks may reuse a concept id
// (for example hello in Go and Dart); finished sets carry track/concept keys
// so finishing a concept in one track never unlocks another track.
export function finishedConceptIds(
	lessons: LessonForProgress[],
	finishedKeys: Set<string>,
): Set<string> {
	const out = new Set<string>();
	for (const lesson of lessons) {
		if (finishedKeys.has(lessonKey(lesson.trackId, lesson.lessonId))) out.add(conceptKey(lesson.trackId, lesson.conceptId));
	}
	return out;
}

export function isConceptFinished(finishedConcepts: Set<string>, trackId: string, conceptId: string): boolean {
	return finishedConcepts.has(conceptKey(trackId, conceptId));
}

export function missingPrerequisites(
	lesson: LessonForProgress,
	finishedConcepts: Set<string>,
): string[] {
	return lesson.prerequisites.filter((p) => !finishedConcepts.has(conceptKey(lesson.trackId, p)));
}

export function missingConceptPrerequisites(
	trackId: string,
	prerequisites: string[],
	finishedConcepts: Set<string>,
): string[] {
	return prerequisites.filter((p) => !finishedConcepts.has(conceptKey(trackId, p)));
}

export function lessonIsLocked(
	lesson: LessonForProgress,
	finishedConcepts: Set<string>,
	finishedKeys: Set<string>,
): boolean {
	return !finishedKeys.has(lessonKey(lesson.trackId, lesson.lessonId)) && missingPrerequisites(lesson, finishedConcepts).length > 0;
}

export interface ProbeConceptLike {
	trackId: string;
	moduleId: string;
	conceptId: string;
	probeLessonId?: string;
}

export function unfinishedProbeConcepts<T extends ProbeConceptLike>(
	concepts: T[],
	finishedConcepts: Set<string>,
	moduleId?: string,
): T[] {
	return concepts.filter(
		(c) => c.probeLessonId !== undefined && (moduleId === undefined || c.moduleId === moduleId) && !isConceptFinished(finishedConcepts, c.trackId, c.conceptId),
	);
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

export function recentFinishedLessons<T extends LessonForProgress>(
	finished: FinishedRecord[],
	lessons: T[],
	limit = 5,
): T[] {
	return [...finished]
		.sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt))
		.map((f) => lessons.find((l) => lessonKey(l.trackId, l.lessonId) === f.id))
		.filter((l): l is T => l !== undefined)
		.slice(0, limit);
}

export function reviewDueLessons<T extends LessonForProgress>(
	finished: FinishedRecord[],
	lessons: T[],
	now = Date.now(),
	limit = 10,
): T[] {
	const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
	return [...finished]
		.filter((f) => {
			const t = Date.parse(f.finishedAt);
			return !Number.isNaN(t) && now - t > sevenDaysMs;
		})
		.sort((a, b) => Date.parse(a.finishedAt) - Date.parse(b.finishedAt) || a.id.localeCompare(b.id))
		.map((f) => lessons.find((l) => lessonKey(l.trackId, l.lessonId) === f.id))
		.filter((l): l is T => l !== undefined)
		.slice(0, limit);
}

/**
 * Review start step (pure): a finished lesson reopened for review starts at
 * the first recall step, else the first predict step, retrieval before
 * re-reading. -1 means no override (keep the normal entry), for unfinished
 * lessons, exams (gate/deadline must not be bypassed) and test-out probes.
 */
export function reviewStartIndex(
	steps: readonly { type: string }[],
	opts: { finished: boolean; exam: boolean; probe: boolean },
): number {
	if (!opts.finished || opts.exam || opts.probe) return -1;
	const recall = steps.findIndex((s) => s.type === 'recall');
	if (recall >= 0) return recall;
	return steps.findIndex((s) => s.type === 'predict');
}

export function pickContinueLesson<T extends LessonForProgress>(
	orderedLessons: T[],
	finishedKeys: Set<string>,
	activity: Map<string, number>,
): T | undefined {
	const finishedConcepts = finishedConceptIds(orderedLessons, finishedKeys);
	const isCandidate = (lesson: T) => lessonIsLocked(lesson, finishedConcepts, finishedKeys) === false && !finishedKeys.has(lessonKey(lesson.trackId, lesson.lessonId));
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

/** First unfinished, unlocked, non-probe lesson in catalog order (array order as given). */
export function nextLessonInOrder<T extends LessonForProgress & { probe?: boolean }>(
	orderedLessons: T[],
	finishedKeys: Set<string>,
): T | undefined {
	const finishedConcepts = finishedConceptIds(orderedLessons, finishedKeys);
	return orderedLessons.find(
		(lesson) =>
			lesson.probe !== true &&
			!finishedKeys.has(lessonKey(lesson.trackId, lesson.lessonId)) &&
			!lessonIsLocked(lesson, finishedConcepts, finishedKeys),
	);
}

export interface SubStageMaxes {
	showCodeMax?: number;
	diagramMaxStage?: number;
	traceMaxStage?: number;
	questionFrame?: number;
}

export interface LastSubStage {
	focus: number;
	diagram: number;
	trace: number;
}

/**
 * Backward-crossing landing (pure): entering a step from the next one lands
 * on its last valid sub-stage, mirroring a full forward traversal.
 * - showCode/diagram: their existing maxima.
 * - trace with a pick: traceMaxStage; without a pick, clamped to
 *   min(traceMaxStage, questionFrame) so the gate still requires a pick to
 *   advance beyond the question frame.
 * - every other type: zeros. Negative/zero/non-finite maxima clamp to 0.
 * Maxima are passed in (computed from the target step) so this stays free of
 * lesson/content types.
 */
export function lastSubStageFor(
	stepType: string | undefined,
	maxes: SubStageMaxes,
	hasPick: boolean,
): LastSubStage {
	const clamp = (v: number | undefined): number =>
		v === undefined || !Number.isFinite(v) ? 0 : Math.max(0, Math.trunc(v));
	if (stepType === 'showCode') return { focus: clamp(maxes.showCodeMax), diagram: 0, trace: 0 };
	if (stepType === 'diagram') return { focus: 0, diagram: clamp(maxes.diagramMaxStage), trace: 0 };
	if (stepType === 'trace') {
		const traceMax = clamp(maxes.traceMaxStage);
		const trace = hasPick ? traceMax : Math.min(traceMax, clamp(maxes.questionFrame));
		return { focus: 0, diagram: 0, trace };
	}
	return { focus: 0, diagram: 0, trace: 0 };
}

export interface ShowAnswerGateInput {
	attempts: number;
	examMode: boolean;
	alreadyCorrect: boolean;
}

/**
 * Friction gate for "Show answer" (pure): the answer may be shown only
 * after at least 2 failed attempts on the step, never in exam mode, and
 * never when the current answer is already correct. Attempts are
 * session-only state in Player (a reload resets the gate); only the
 * revealed/skipped outcome persists.
 */
export function canShowAnswer({ attempts, examMode, alreadyCorrect }: ShowAnswerGateInput): boolean {
	return attempts >= 2 && !examMode && !alreadyCorrect;
}

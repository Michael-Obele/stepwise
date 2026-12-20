import { error } from '@sveltejs/kit';
import { getModule, getRawLesson, getTrack } from '#lib/content/load.server';
import { highlightLessonSteps } from '#lib/content/highlight.server';
import type { Lesson } from '#lib/content/types';
import { lessonSchema, v } from '#lib/content/schema';
import type { PageServerLoad } from './$types';

// Minimal faithful replica of the sequence rules in scripts/content-check.ts
// (checkSequence). That checker is a script, not an importable module, and
// its checkSequence is not exported, so the rules are replicated here as
// preview warnings (never errors). Compile proof stays with
// `bun run content:check`; preview deliberately does not run code.
function sequenceWarnings(types: string[]): string[] {
	const out: string[] = [];
	const firstTeach = types.findIndex((t) => t === 'showCode' || t === 'diagram');
	const lastIndex = types.length - 1;
	const firstPredict = types.findIndex(
		(t, idx) =>
			t === 'predict' ||
			t === 'quiz' ||
			t === 'match' ||
			t === 'labelDiagram' ||
			t === 'diagramSpotbug' ||
			t === 'stageOrder' ||
			t === 'order' ||
			t === 'trace' ||
			(t === 'recall' && idx < lastIndex),
	);
	const firstRun = types.findIndex((t) => t === 'run');
	const firstDo = types.findIndex((t) => t === 'fill' || t === 'edit' || t === 'parsons');
	if (firstTeach === -1) out.push('sequence: needs a showCode or diagram step');
	if (firstPredict === -1) out.push('sequence: needs a predict-class step (predict, quiz, match, order, trace, labelDiagram, diagramSpotbug, stageOrder, or mid-lesson recall)');
	if (firstTeach !== -1 && firstPredict !== -1 && firstPredict < firstTeach) {
		out.push('sequence: predict-class step must come after the first teach step');
	}
	if (firstRun !== -1 && firstPredict !== -1 && firstRun < firstPredict) {
		out.push('sequence: predict-class step must come before the first run step');
	}
	if (firstDo === -1) out.push('sequence: needs a do-class step (fill, edit, or parsons)');
	const lastType = types[types.length - 1];
	if (lastType !== 'recap' && lastType !== 'recall') out.push('sequence: last step must be recap, or recall as the closing step');
	return out;
}

export const load: PageServerLoad = async ({ params }) => {
	let rawResult: Awaited<ReturnType<typeof getRawLesson>>;
	try {
		rawResult = await getRawLesson(params.track, params.lesson);
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		if (message.includes('not found') || message.includes('ENOENT')) error(404, 'Lesson not found');
		throw err;
	}
	const warnings: string[] = [];
	if (rawResult.parseError) warnings.push('JSON parse: ' + rawResult.parseError);
	const result = v.safeParse(lessonSchema, rawResult.raw);
	if (!result.success) {
		for (const issue of result.issues) {
			const issuePath = issue.path?.map((p) => String(p.key)).join('.') ?? '(root)';
			warnings.push(issuePath + ' — ' + issue.message);
		}
	}
	const raw = rawResult.raw as { id?: unknown } | null;
	if (raw && typeof raw.id === 'string' && raw.id !== params.lesson) {
		warnings.push('id — lesson id ' + raw.id + ' does not match file name ' + params.lesson);
	}
	let moduleId = '';
	let moduleTitle = '';
	let trackTitle = params.track;
	let nextLesson: { href: string; title: string } | null = null;
	try {
		const track = await getTrack(params.track);
		trackTitle = track.title;
		let currentModuleId = '';
		let currentModuleTitle = '';
		let currentLessons: string[] = [];
		const trackConceptIds = new Set<string>();
		let currentModuleConceptIds = new Set<string>();
		let modulesLoaded = 0;
		for (const mid of track.modules) {
			try {
				const mod = await getModule(params.track, mid);
				modulesLoaded++;
				for (const c of mod.concepts) trackConceptIds.add(c.id);
				if (mod.lessons.includes(params.lesson)) {
					currentModuleId = mod.id;
					currentModuleTitle = mod.title;
					currentLessons = mod.lessons;
					currentModuleConceptIds = new Set(mod.concepts.map((c) => c.id));
				}
			} catch {
				continue;
			}
		}
		// Sequence + reference warnings (replicating content-check rules as
		// warnings, not errors). Reference checks run only when every module
		// loaded, so an unreadable module cannot false-flag a valid slug.
		const rawObj =
			rawResult.raw !== null && typeof rawResult.raw === 'object'
				? (rawResult.raw as Record<string, unknown>)
				: null;
		if (rawObj && Array.isArray(rawObj.steps)) {
			const stepTypes = rawObj.steps.map((s) =>
				s !== null && typeof s === 'object' ? String((s as { type?: unknown }).type ?? '') : '',
			);
			for (const w of sequenceWarnings(stepTypes)) warnings.push(w);
		}
		if (rawObj && modulesLoaded === track.modules.length) {
			if (typeof rawObj.concept === 'string' && currentModuleId && !currentModuleConceptIds.has(rawObj.concept)) {
				warnings.push('concept not in module concepts: ' + rawObj.concept);
			}
			if (Array.isArray(rawObj.prerequisites)) {
				for (const pre of rawObj.prerequisites) {
					if (typeof pre === 'string' && !trackConceptIds.has(pre)) {
						warnings.push('lesson prerequisite missing from track concepts: ' + pre);
					}
				}
			}
			if (Array.isArray(rawObj.steps)) {
				rawObj.steps.forEach((s, i) => {
					if (s === null || typeof s !== 'object') return;
					const rec = s as { type?: unknown; nextConcept?: unknown };
					if (typeof rec.nextConcept === 'string' && (rec.type === 'recap' || rec.type === 'recall') && !trackConceptIds.has(rec.nextConcept)) {
						warnings.push(rec.type + ' nextConcept missing from track concepts: ' + rec.nextConcept + ' (step ' + (i + 1) + ')');
					}
				});
			}
		}
		moduleId = currentModuleId;
		moduleTitle = currentModuleTitle;
		if (currentModuleId) {
			const inModule = currentLessons.indexOf(params.lesson);
			let nextId: string | null =
				inModule >= 0 && inModule < currentLessons.length - 1 ? currentLessons[inModule + 1] : null;
			if (!nextId) {
				const modIndex = track.modules.indexOf(currentModuleId);
				for (let mi = modIndex + 1; mi < track.modules.length; mi++) {
					try {
						const nextMod = await getModule(params.track, track.modules[mi]);
						if (nextMod.lessons.length > 0) {
							nextId = nextMod.lessons[0];
							break;
						}
					} catch {
						continue;
					}
				}
			}
			if (nextId) {
				let title = nextId;
				try {
					const nextRaw = await getRawLesson(params.track, nextId);
					const rawTitle = (nextRaw.raw as { title?: unknown } | null)?.title;
					if (typeof rawTitle === 'string' && rawTitle.length > 0) title = rawTitle;
				} catch {
					// Fall back to the id as the title; the href stays correct.
				}
				nextLesson = { href: '/learn/' + params.track + '/' + nextId, title };
			}
		}
	} catch {
		// Module/next context is best-effort in preview; the draft itself still renders.
	}
	if (rawResult.raw && typeof rawResult.raw === 'object') {
		await highlightLessonSteps(rawResult.raw as Lesson, params.track);
	}
	return {
		lesson: rawResult.raw,
		warnings,
		valid: result.success && !rawResult.parseError,
		trackId: params.track,
		lessonId: params.lesson,
		moduleId,
		moduleTitle,
		trackTitle,
		nextLesson
	};
};

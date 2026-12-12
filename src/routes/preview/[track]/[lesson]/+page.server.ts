import { error } from '@sveltejs/kit';
import { getModule, getRawLesson, getTrack } from '../../../../lib/content/load.server';
import { highlightLessonSteps } from '../../../../lib/content/highlight.server';
import type { Lesson } from '../../../../lib/content/types';
import { lessonSchema, v } from '../../../../lib/content/schema';
import type { PageServerLoad } from './$types';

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
		for (const mid of track.modules) {
			try {
				const mod = await getModule(params.track, mid);
				if (mod.lessons.includes(params.lesson)) {
					currentModuleId = mod.id;
					currentModuleTitle = mod.title;
					currentLessons = mod.lessons;
					break;
				}
			} catch {
				continue;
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
		await highlightLessonSteps(rawResult.raw as Lesson);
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

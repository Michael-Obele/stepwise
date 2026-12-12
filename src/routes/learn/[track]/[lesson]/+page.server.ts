import { error } from '@sveltejs/kit';
import { getLesson, getModule, getTrack } from '../../../../lib/content/load.server';
import { highlightLessonSteps } from '../../../../lib/content/highlight.server';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	try {
		const { lesson, module: mod } = await getLesson(params.track, params.lesson);
		await highlightLessonSteps(lesson);
		let trackTitle = params.track;
		let nextLesson: { href: string; title: string } | null = null;
		try {
			const track = await getTrack(params.track);
			trackTitle = track.title;
			const inModule = mod.lessons.indexOf(params.lesson);
			let nextId: string | null =
				inModule >= 0 && inModule < mod.lessons.length - 1 ? mod.lessons[inModule + 1] : null;
			if (!nextId) {
				const modIndex = track.modules.indexOf(mod.id);
				for (let mi = modIndex + 1; mi < track.modules.length; mi++) {
					try {
						const nextMod = await getModule(params.track, track.modules[mi]);
						if (nextMod.lessons.length > 0) {
							nextId = nextMod.lessons[0];
							break;
						}
					} catch {
						// Skip unreadable next module; current lesson still loads.
						continue;
					}
				}
			}
			if (nextId) {
				let title = nextId;
				try {
					const nl = await getLesson(params.track, nextId);
					title = nl.lesson.title;
				} catch {
					// Fall back to the id as the title; the href stays correct.
				}
				nextLesson = { href: '/learn/' + params.track + '/' + nextId, title };
			}
		} catch {
			// Track/next-lesson context is best-effort; the lesson itself loaded above.
		}
		return {
			lesson,
			moduleId: mod.id,
			moduleTitle: mod.title,
			trackId: params.track,
			trackTitle,
			nextLesson
		};
	} catch {
		error(404, 'Lesson not found');
	}
};

import { access, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { error } from '@sveltejs/kit';
import { assertValidId, getLesson, getModule, getTrack, ID_PATTERN } from '../../../../lib/content/load.server';
import { highlightLessonSteps } from '../../../../lib/content/highlight.server';
import type { PageServerLoad } from './$types';

// A lesson whose file exists but cannot be parsed/loaded is a data problem
// (500), not a missing lesson (404). Existence is checked on the filesystem
// by scanning module folders, so it still works when track/module JSON is
// the corrupt part. Mirrors the content-root paths in load.server.ts.
async function lessonFileExists(trackId: string, lessonId: string): Promise<boolean> {
	try {
		assertValidId(trackId, 'track');
		assertValidId(lessonId, 'lesson');
		const modulesDir = join(process.cwd(), 'content', trackId, 'modules');
		for (const moduleId of await readdir(modulesDir)) {
			if (!ID_PATTERN.test(moduleId)) continue;
			try {
				await access(join(modulesDir, moduleId, 'lessons', lessonId + '.json'));
				return true;
			} catch {
				// Not in this module; keep looking.
			}
		}
	} catch {
		return false;
	}
	return false;
}

export const load: PageServerLoad = async ({ params }) => {
	try {
		const { lesson, module: mod } = await getLesson(params.track, params.lesson);
		await highlightLessonSteps(lesson, params.track);
		let trackTitle = params.track;
		let nextLesson: { href: string; title: string } | null = null;
		let nextConcept: { slug: string; title: string; href: string } | null = null;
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
			// Next-concept link: resolve a recap/recall nextConcept slug to its
			// concept title across this track's modules, in catalog order.
			const slugStep = lesson.steps.find((s) => (s.type === 'recap' || s.type === 'recall') && s.nextConcept);
			const nextSlug = slugStep && (slugStep.type === 'recap' || slugStep.type === 'recall') ? slugStep.nextConcept : null;
			if (nextSlug) {
				for (const mid of track.modules) {
					try {
						const cm = await getModule(params.track, mid);
						const concept = cm.concepts.find((c) => c.id === nextSlug);
						if (concept) {
							nextConcept = { slug: nextSlug, title: concept.title, href: '/concepts/' + params.track + '/' + nextSlug };
							break;
						}
					} catch {
						continue;
					}
				}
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
			nextLesson,
			nextConcept
		};
	} catch {
		if (await lessonFileExists(params.track, params.lesson)) {
			error(500, 'This lesson exists, but its data could not be loaded. Run bun run content:check in a local copy to find the problem.');
		}
		error(404, 'Lesson not found');
	}
};

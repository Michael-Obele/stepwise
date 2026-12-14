import { lessonTypeEntries } from '../../lib/content/lessonTypes';
import { highlightLessonSteps } from '../../lib/content/highlight.server';
import type { Lesson, Step } from '../../lib/content/types';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const entries = await Promise.all(
		lessonTypeEntries.map(async (entry) => {
			const lesson: Lesson = {
				schema: 1,
				id: 'showcase-' + entry.id,
				title: entry.label,
				concept: 'showcase',
				prerequisites: [],
				minutes: 1,
				sources: [],
				steps: [
				structuredClone(entry.step),
				{ type: 'say', say: 'That is the ' + entry.label + ' example. Pick another type above.' } as Step
			]
			};
			await highlightLessonSteps(lesson, 'python');
			return {
				id: entry.id,
				label: entry.label,
				group: entry.group,
				blurb: entry.blurb,
				askHint: entry.askHint,
				trackId: entry.trackId,
				lesson
			};
		})
	);
	return { entries };
};

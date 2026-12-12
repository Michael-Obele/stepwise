import { error } from '@sveltejs/kit';
import { getRawLesson } from '../../../../lib/content/load.server';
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
	return {
		lesson: rawResult.raw,
		warnings,
		valid: result.success && !rawResult.parseError,
		trackId: params.track,
		lessonId: params.lesson
	};
};

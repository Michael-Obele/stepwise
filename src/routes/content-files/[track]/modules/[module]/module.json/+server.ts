import { readFile, realpath } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { assertValidId, getModule, getTrack, listTracks } from '../../../../../../lib/content/load.server';

const contentRoot = () => join(process.cwd(), 'content');

async function assertInsideContentRoot(path: string): Promise<void> {
	const rootReal = await realpath(contentRoot());
	const parentReal = await realpath(dirname(path));
	if (parentReal !== rootReal && !parentReal.startsWith(rootReal + sep)) {
		throw new Error('path escapes content root: ' + path);
	}
}

function notFound(): Response {
	return json({ error: 'not found' }, { status: 404 });
}

export const GET: RequestHandler = async ({ params }) => {
	const trackId = params.track ?? '';
	const moduleId = params.module ?? '';
	try {
		assertValidId(trackId, 'track');
		assertValidId(moduleId, 'module');
		const tracks = await listTracks();
		if (!tracks.some((track) => track.id === trackId)) return notFound();
		const track = await getTrack(trackId);
		if (!track.modules.includes(moduleId)) return notFound();
		await getModule(trackId, moduleId);
		const filePath = join(contentRoot(), trackId, 'modules', moduleId, 'module.json');
		await assertInsideContentRoot(filePath);
		const text = await readFile(filePath, 'utf8');
		JSON.parse(text) as unknown;
		return new Response(text, {
			headers: {
				'content-type': 'application/json',
				'content-disposition': 'attachment; filename="module.json"'
			}
		});
	} catch {
		return notFound();
	}
};

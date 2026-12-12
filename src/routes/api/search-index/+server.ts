import { json } from '@sveltejs/kit';
import { buildSearchIndex } from '../../../lib/content/load.server';

export async function GET() {
	const index = await buildSearchIndex();
	return json(index, {
		headers: {
			'cache-control': 'public, max-age=60'
		}
	});
}

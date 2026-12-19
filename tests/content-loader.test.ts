import { describe, expect, test } from 'bun:test';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
	assertValidId,
	getTrackCatalog,
	listAllLessons,
	listTracks,
} from '../src/lib/content/load.server';
import { getCurriculumStats } from '../src/lib/content/stats.server';

// Expected counts are computed from the content/ tree on disk in this test,
// never hardcoded, so adding a lesson updates the expectation automatically.
const contentRoot = join(process.cwd(), 'content');

async function diskTrackIds(): Promise<string[]> {
	const entries = await readdir(contentRoot, { withFileTypes: true });
	const ids: string[] = [];
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const files = await readdir(join(contentRoot, entry.name));
		if (files.includes('track.json')) ids.push(entry.name);
	}
	return ids.sort();
}

async function diskLessonFileCount(): Promise<number> {
	let count = 0;
	for (const trackId of await diskTrackIds()) {
		const modulesDir = join(contentRoot, trackId, 'modules');
		for (const moduleId of await readdir(modulesDir)) {
			const lessonsDir = join(modulesDir, moduleId, 'lessons');
			for (const file of await readdir(lessonsDir)) {
				if (file.endsWith('.json')) count += 1;
			}
		}
	}
	return count;
}

describe('content loader against the real content/ tree', () => {
	test('listTracks returns the on-disk tracks in sorted order', async () => {
		const tracks = await listTracks();
		const expected = await diskTrackIds();
		expect(expected.length).toBeGreaterThan(0);
		expect(tracks.map((t) => t.id)).toEqual(expected);
	});

	test('listAllLessons count equals the lesson JSON file count on disk', async () => {
		const all = await listAllLessons();
		const expected = await diskLessonFileCount();
		expect(expected).toBeGreaterThan(0);
		expect(all).toHaveLength(expected);
	});

	test('per-track catalog lesson counts sum to the on-disk total', async () => {
		let total = 0;
		for (const track of await listTracks()) {
			const catalog = await getTrackCatalog(track.id);
			expect(catalog.track.id).toBe(track.id);
			expect(catalog.modules).toHaveLength(track.modules.length);
			// Every catalogued lesson belongs to a module in this track.
			for (const lesson of catalog.lessons) {
				expect(catalog.modules.some((m) => m.id === lesson.moduleId)).toBe(true);
			}
			total += catalog.lessons.length;
		}
		expect(total).toBe(await diskLessonFileCount());
	});

	test('assertValidId accepts kebab ids and rejects traversal-shaped ids', () => {
		expect(() => assertValidId('go', 'track')).not.toThrow();
		expect(() => assertValidId('01-hello-world', 'lesson')).not.toThrow();
		for (const bad of ['../outside', 'a/b', 'UPPER', '-leading-dash', '', 'has space', 'dot.name']) {
			expect(() => assertValidId(bad, 'track')).toThrow();
		}
	});
});

describe('curriculum stats aggregation', () => {
	test('step mix groups sum to each row total and to the catalogued step count', async () => {
		const { stepMix } = await getCurriculumStats();
		const all = await listAllLessons();

		const stepsByTrack = new Map<string, number>();
		for (const { track, lesson } of all) {
			stepsByTrack.set(track.id, (stepsByTrack.get(track.id) ?? 0) + lesson.steps.length);
		}

		expect(stepMix.map((r) => r.trackId)).toEqual((await listTracks()).map((t) => t.id));
		for (const row of stepMix) {
			expect(row.read + row.predict + row.do + row.check + row.map + row.finish).toBe(row.total);
			expect(row.total).toBe(stepsByTrack.get(row.trackId));
		}
	});

	test('minutes by track sum per module and match the lesson minutes total', async () => {
		const { minutesByTrack } = await getCurriculumStats();
		const all = await listAllLessons();

		let expectedGrandTotal = 0;
		const expectedByTrackModule = new Map<string, number>();
		for (const { track, module: mod, lesson } of all) {
			expectedGrandTotal += lesson.minutes;
			const key = track.id + '/' + mod.id;
			expectedByTrackModule.set(key, (expectedByTrackModule.get(key) ?? 0) + lesson.minutes);
		}

		let grandTotal = 0;
		for (const row of minutesByTrack) {
			const moduleSum = Object.values(row.minutesByModule).reduce((a, b) => a + b, 0);
			expect(row.totalMinutes).toBe(moduleSum);
			for (const [moduleId, minutes] of Object.entries(row.minutesByModule)) {
				expect(minutes).toBe(expectedByTrackModule.get(row.trackId + '/' + moduleId));
			}
			grandTotal += row.totalMinutes;
		}
		expect(grandTotal).toBe(expectedGrandTotal);
	});
});

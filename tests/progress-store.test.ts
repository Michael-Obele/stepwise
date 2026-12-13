import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import 'fake-indexeddb/auto';
import { parseProgress, serializeProgress } from '../src/lib/progress/exportImport';
import type { ProgressExport } from '../src/lib/progress/exportImport';

// store.ts gates on `typeof window !== 'undefined'` and svelte-idb on
// `globalThis.indexedDB`; fake-indexeddb/auto installs the latter, and the
// test process stands in for window. The stepwise database here is the
// in-memory fake one, never a browser profile.
(globalThis as unknown as Record<string, unknown>).window = globalThis;

const store = await import('../src/lib/progress/store');
const {
	clearProgress,
	loadProgress,
	putFinishedRecord,
	putSettingValue,
	replaceProgress,
} = store;

const ISO = '2026-01-02T03:04:05.000Z';

function exportPayload(overrides: Partial<ProgressExport> = {}): ProgressExport {
	return {
		schema: 1,
		exportedAt: ISO,
		finished: {
			'go/01-hello': { finishedAt: ISO, skipped: [], attested: [0], verified: [1] },
		},
		answers: {
			'go/01-hello#0': { picked: 2, updatedAt: ISO },
		},
		settings: { reducedMotion: 'reduce' },
		...overrides,
	};
}

afterAll(async () => {
	await clearProgress().catch(() => undefined);
	const g = globalThis as unknown as Record<string, unknown>;
	delete g['window'];
	delete g['indexedDB'];
	for (const key of Object.keys(g)) {
		if (key.startsWith('IDB')) delete g[key];
	}
});

beforeEach(async () => {
	await clearProgress();
});

describe('loadProgress on an empty database', () => {
	test('defaults to empty finished/answers/settings', async () => {
		await expect(loadProgress()).resolves.toEqual({ finished: [], answers: [], settings: [] });
	});
});

describe('replaceProgress success', () => {
	test('replaces finished/answers, writes reducedMotion, and resets generic settings', async () => {
		await putFinishedRecord({
			id: 'rust/old-lesson',
			finishedAt: ISO,
			skipped: [],
			attested: [],
			verified: [],
		});
		await putSettingValue('demo:pick', { secret: 'generic' });

		await replaceProgress(exportPayload());

		const loaded = await loadProgress();
		expect(loaded.finished.map((r) => r.id)).toEqual(['go/01-hello']);
		expect(loaded.answers.map((r) => r.id)).toEqual(['go/01-hello#0']);
		expect(loaded.settings).toEqual([{ id: 'reducedMotion', reducedMotion: 'reduce' }]);
	});

	test('round-trips through serializeProgress/parseProgress', async () => {
		await replaceProgress(exportPayload());

		const parsed = parseProgress(serializeProgress(await loadProgress()));
		expect(parsed.finished['go/01-hello']).toEqual({
			finishedAt: ISO,
			skipped: [],
			attested: [0],
			verified: [1],
		});
		expect(parsed.answers['go/01-hello#0']).toEqual({ picked: 2, updatedAt: ISO });
		expect(parsed.settings).toEqual({ reducedMotion: 'reduce' });
	});

	test('clearProgress empties all stores', async () => {
		await replaceProgress(exportPayload());
		await clearProgress();
		await expect(loadProgress()).resolves.toEqual({ finished: [], answers: [], settings: [] });
	});
});

describe('replaceProgress rollback', () => {
	test('a record that cannot be structured-cloned mid-import restores the snapshot', async () => {
		// Seed the pre-import state: one finished record, reducedMotion, and a
		// generic setting that only the raw snapshot (not the export) carries.
		await replaceProgress(
			exportPayload({
				finished: {
					'python/seeded': { finishedAt: ISO, skipped: [1], attested: [2], verified: [] },
				},
				answers: {},
				settings: { reducedMotion: 'full' },
			}),
		);
		await putSettingValue('position:python/seeded', 7);

		// Engineered mid-write failure: the first finished record writes fine,
		// the second carries a function, which IndexedDB structured clone
		// rejects (DataCloneError) after clearProgress has already run.
		const poisoned = exportPayload({
			finished: {
				'go/written-first': { finishedAt: ISO, skipped: [], attested: [], verified: [] },
				'go/poisoned': {
					finishedAt: ISO,
					skipped: [(() => 'not cloneable') as unknown as number],
					attested: [],
					verified: [],
				},
			},
			answers: {},
		});

		await expect(replaceProgress(poisoned)).rejects.toThrow(
			/replaceProgress failed; attempted rollback to previous progress/,
		);

		const loaded = await loadProgress();
		// Snapshot restored: the seeded record is back, the partially written
		// import record is gone, and generic settings survive via the raw
		// snapshot records.
		expect(loaded.finished).toEqual([
			{ id: 'python/seeded', finishedAt: ISO, skipped: [1], attested: [2], verified: [] },
		]);
		expect(loaded.answers).toEqual([]);
		expect(loaded.settings).toEqual(
			expect.arrayContaining([
				{ id: 'reducedMotion', reducedMotion: 'full' },
				{ id: 'position:python/seeded', value: 7 },
			]),
		);
		expect(loaded.settings).toHaveLength(2);
	});
});

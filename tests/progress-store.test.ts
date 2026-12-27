import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import 'fake-indexeddb/auto';
import { mergeProgress, parseProgress, serializeProgress } from '../src/lib/progress/exportImport';
import type { ProgressExport } from '../src/lib/progress/exportImport';

// store.ts gates on `typeof window !== 'undefined'` and svelte-idb on
// `globalThis.indexedDB`; fake-indexeddb/auto installs the latter, and the
// test process stands in for window. The stepwise database here is the
// in-memory fake one, never a browser profile.
(globalThis as unknown as Record<string, unknown>).window = globalThis;

const store = await import('../src/lib/progress/store');
// progressSync reads the shared companion status, which is a Svelte rune
// module and cannot load under bun test. Mock it with a mutable plain object
// so tests can set the resolved url the way a probe would.
const mockCompanionStatus: { url: string | null } = { url: null };
mock.module('../src/lib/runner/companionStatus.svelte', () => ({
	companionStatus: mockCompanionStatus,
}));
const { resolveCompanionSyncBaseUrl, syncProgressWithCompanion } = await import(
	'../src/lib/runner/progressSync'
);
const {
	clearProgress,
	deleteSettingValue,
	getSettingValue,
	loadProgress,
	mergeProgressIntoDb,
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

async function clearContentSyncSettings(): Promise<void> {
	const { settings } = await loadProgress();
	for (const record of settings) {
		if (record.id.startsWith('contentSync:')) await deleteSettingValue(record.id);
	}
}

afterAll(async () => {
	// Bun 1.5 has mock.restore() but cannot evict an already cached ESM
	// namespace, so reset the shared mock object as well: no live state is
	// left behind for later test files.
	mockCompanionStatus.url = null;
	mock.restore();
	await clearContentSyncSettings().catch(() => undefined);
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
	await clearContentSyncSettings();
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

	test('clearProgress keeps contentSync:* settings', async () => {
		await replaceProgress(exportPayload());
		await putSettingValue('contentSync:manifest', { files: [] });
		await putSettingValue('contentSync:file:go/track.json', '{"id":"go"}');
		await putSettingValue('contentSync:newTracks', ['go']);
		await putSettingValue('demo:pick', { track: 'go' });

		await clearProgress();

		expect((await loadProgress()).settings.filter((s) => !s.id.startsWith('contentSync:'))).toEqual([]);
		expect(await getSettingValue('contentSync:manifest')).toEqual({ files: [] });
		expect(await getSettingValue('contentSync:file:go/track.json')).toBe('{"id":"go"}');
		expect(await getSettingValue('contentSync:newTracks')).toEqual(['go']);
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

const EARLY = '2026-01-01T00:00:00.000Z';
const LATE = '2026-02-01T00:00:00.000Z';

function finishedAt(finishedAt: string) {
	return { finishedAt, skipped: [], attested: [], verified: [] };
}

describe('mergeProgress', () => {
	test('empty current takes the incoming records', () => {
		const incoming = exportPayload();
		const merged = mergeProgress(
			{ schema: 1, exportedAt: EARLY, finished: {}, answers: {}, settings: {} },
			incoming,
		);
		expect(merged.finished).toEqual(incoming.finished);
		expect(merged.answers).toEqual(incoming.answers);
		expect(merged.settings).toEqual({ reducedMotion: 'reduce' });
	});

	test('empty incoming keeps the current records', () => {
		const current = exportPayload();
		const merged = mergeProgress(current, {
			schema: 1,
			exportedAt: LATE,
			finished: {},
			answers: {},
			settings: {},
		});
		expect(merged.finished).toEqual(current.finished);
		expect(merged.answers).toEqual(current.answers);
		expect(merged.settings).toEqual({ reducedMotion: 'reduce' });
	});

	test('finished: the later timestamp wins from either side', () => {
		const current = exportPayload({ finished: { 'go/a': finishedAt(LATE) } });
		const incoming = exportPayload({ finished: { 'go/a': finishedAt(EARLY) } });
		expect(mergeProgress(current, incoming).finished['go/a']).toEqual(finishedAt(LATE));
		expect(mergeProgress(incoming, current).finished['go/a']).toEqual(finishedAt(LATE));
	});

	test('answers: the later timestamp wins from either side', () => {
		const current = exportPayload({ answers: { 'go/a#1': { picked: 2, updatedAt: LATE } } });
		const incoming = exportPayload({ answers: { 'go/a#1': { picked: 1, updatedAt: EARLY } } });
		expect(mergeProgress(current, incoming).answers['go/a#1']).toEqual({ picked: 2, updatedAt: LATE });
		expect(mergeProgress(incoming, current).answers['go/a#1']).toEqual({ picked: 2, updatedAt: LATE });
	});

	test('a timestamp tie goes to the incoming copy', () => {
		const current = exportPayload({ finished: { 'go/a': finishedAt(ISO) } });
		const incoming = exportPayload({
			finished: { 'go/a': { ...finishedAt(ISO), attested: [3] } },
		});
		expect(mergeProgress(current, incoming).finished['go/a']).toEqual({
			...finishedAt(ISO),
			attested: [3],
		});
	});

	test('a missing timestamp falls back to exportedAt', () => {
		const noStamp = { skipped: [], attested: [1], verified: [] } as unknown as ProgressExport['finished'][string];
		const incoming = exportPayload({
			exportedAt: EARLY,
			finished: { 'go/a': { ...finishedAt(LATE), attested: [2] } },
		});
		expect(
			mergeProgress(exportPayload({ exportedAt: EARLY, finished: { 'go/a': noStamp } }), incoming).finished[
				'go/a'
			],
		).toEqual({ ...finishedAt(LATE), attested: [2] });
		const olderIncoming = exportPayload({
			exportedAt: EARLY,
			finished: { 'go/a': { ...finishedAt(EARLY), attested: [2] } },
		});
		expect(
			mergeProgress(exportPayload({ exportedAt: LATE, finished: { 'go/a': noStamp } }), olderIncoming).finished[
				'go/a'
			],
		).toEqual(noStamp);
	});

	test('settings: the current device choice wins when defined', () => {
		const current = exportPayload({ settings: { reducedMotion: 'full' } });
		const incoming = exportPayload({ settings: { reducedMotion: 'reduce' } });
		expect(mergeProgress(current, incoming).settings).toEqual({ reducedMotion: 'full' });
		expect(mergeProgress({ ...current, settings: {} }, incoming).settings).toEqual({
			reducedMotion: 'reduce',
		});
	});

	test('the id union is complete', () => {
		const current = exportPayload({
			finished: { 'go/a': finishedAt(EARLY), 'go/shared': finishedAt(EARLY) },
			answers: { 'go/a#0': { updatedAt: EARLY } },
		});
		const incoming = exportPayload({
			finished: { 'rust/b': finishedAt(EARLY), 'go/shared': finishedAt(LATE) },
			answers: { 'rust/b#1': { updatedAt: EARLY }, 'go/a#0': { updatedAt: LATE } },
		});
		const merged = mergeProgress(current, incoming);
		expect(Object.keys(merged.finished).sort()).toEqual(['go/a', 'go/shared', 'rust/b']);
		expect(Object.keys(merged.answers).sort()).toEqual(['go/a#0', 'rust/b#1']);
	});

	test('does not mutate its inputs', () => {
		const current = exportPayload({ finished: { 'go/a': finishedAt(LATE) } });
		const incoming = exportPayload({
			finished: { 'go/a': finishedAt(EARLY), 'rust/b': finishedAt(EARLY) },
		});
		const currentBefore = JSON.stringify(current);
		const incomingBefore = JSON.stringify(incoming);
		mergeProgress(current, incoming);
		expect(JSON.stringify(current)).toBe(currentBefore);
		expect(JSON.stringify(incoming)).toBe(incomingBefore);
	});
});

const SYNC_TOKEN = 'sync-test-token-0123456789';

function emptyExport(): ProgressExport {
	return { schema: 1, exportedAt: ISO, finished: {}, answers: {}, settings: {} };
}

let syncServer: ReturnType<typeof Bun.serve> | null = null;
let syncServerStore: ProgressExport = emptyExport();
let syncServerMode: 'ok' | 'forbidden' | 'invalid' | 'error' = 'ok';

function startSyncServer(): string {
	syncServerStore = emptyExport();
	syncServerMode = 'ok';
	syncServer = Bun.serve({
		hostname: '127.0.0.1',
		port: 0,
		async fetch(req) {
			const url = new URL(req.url);
			if (url.pathname !== '/sync' || req.method !== 'POST') {
				return new Response('not found', { status: 404 });
			}
			if (req.headers.get('x-stepwise-token') !== SYNC_TOKEN) {
				return Response.json(
					{ error: 'unauthorized', message: 'Missing or wrong x-stepwise-token header.' },
					{ status: 401 },
				);
			}
			if (syncServerMode === 'forbidden') {
				return Response.json({ error: 'origin-not-allowed', message: 'Origin is not allowed.' }, { status: 403 });
			}
			if (syncServerMode === 'invalid') {
				return Response.json(
					{ error: 'invalid-progress', message: 'Progress body is not a valid progress export.' },
					{ status: 400 },
				);
			}
			if (syncServerMode === 'error') {
				return Response.json(
					{ error: 'sync-failed', message: 'Could not save synced progress.' },
					{ status: 500 },
				);
			}
			const body = (await req.json()) as { progress: ProgressExport };
			syncServerStore = mergeProgress(syncServerStore, body.progress);
			return Response.json({
				ok: true,
				merged: syncServerStore,
				counts: {
					finished: Object.keys(syncServerStore.finished).length,
					answers: Object.keys(syncServerStore.answers).length,
				},
			});
		},
	});
	return 'http://127.0.0.1:' + syncServer.port;
}

function stopSyncServer(): void {
	syncServer?.stop(true);
	syncServer = null;
}

describe('syncProgressWithCompanion', () => {
	beforeEach(() => {
		mockCompanionStatus.url = null;
	});

	/** Stub saved companion host/port; returns a restore function. */
	function stubSavedCompanion(host: string, port: string): () => void {
		const store = new Map<string, string>([
			['stepwise-companion-host', host],
			['stepwise-companion-port', port],
		]);
		const g = globalThis as unknown as Record<string, unknown>;
		const original = g['localStorage'];
		g['localStorage'] = {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => void store.set(k, String(v)),
			removeItem: (k: string) => void store.delete(k),
		};
		return () => {
			if (original === undefined) delete g['localStorage'];
			else g['localStorage'] = original;
		};
	}

	test('resolution order: explicit base wins, then resolved status url, then saved', () => {
		expect(
			resolveCompanionSyncBaseUrl('http://explicit:1', 'http://resolved:2', 'http://saved:3'),
		).toBe('http://explicit:1');
		expect(resolveCompanionSyncBaseUrl(undefined, 'http://resolved:2', 'http://saved:3')).toBe(
			'http://resolved:2',
		);
		expect(resolveCompanionSyncBaseUrl('', null, 'http://saved:3')).toBe('http://saved:3');
		expect(resolveCompanionSyncBaseUrl('  ', '  ', 'http://saved:3')).toBe('http://saved:3');
	});

	test('a resolved fallback url is used when no explicit base is given', async () => {
		const base = startSyncServer();
		const restore = stubSavedCompanion('127.0.0.1', '18977');
		try {
			await replaceProgress(exportPayload());
			mockCompanionStatus.url = base;
			const result = await syncProgressWithCompanion(undefined, SYNC_TOKEN);
			expect(result.kind).toBe('ok');
		} finally {
			stopSyncServer();
			restore();
		}
	});

	test('an explicit baseUrl wins over the resolved status url', async () => {
		const base = startSyncServer();
		const restore = stubSavedCompanion('127.0.0.1', '18977');
		try {
			mockCompanionStatus.url = 'http://127.0.0.1:1';
			const result = await syncProgressWithCompanion(base, SYNC_TOKEN);
			expect(result.kind).toBe('ok');
		} finally {
			stopSyncServer();
			restore();
		}
	});

	test('unreachable names the resolved url and the saved address', async () => {
		const restore = stubSavedCompanion('127.0.0.1', '18977');
		try {
			mockCompanionStatus.url = 'http://127.0.0.1:1';
			const result = await syncProgressWithCompanion(undefined, SYNC_TOKEN);
			expect(result.kind).toBe('unreachable');
			if (result.kind === 'unreachable') {
				expect(result.message).toContain('http://127.0.0.1:1');
				expect(result.message).toContain('http://127.0.0.1:18977');
			}
		} finally {
			restore();
		}
	});

	test('success: sends local progress, merges the server copy back, and returns both counts', async () => {
		const base = startSyncServer();
		try {
			await replaceProgress(exportPayload());
			syncServerStore = {
				...emptyExport(),
				finished: { 'rust/02-new': finishedAt(ISO) },
			};
			const result = await syncProgressWithCompanion(base, SYNC_TOKEN);
			expect(result.kind).toBe('ok');
			if (result.kind !== 'ok') return;
			expect(result.counts).toEqual({ finished: 2, answers: 1 });
			expect(result.serverCounts).toEqual({ finished: 2, answers: 1 });
			const loaded = await loadProgress();
			expect(loaded.finished.map((r) => r.id).sort()).toEqual(['go/01-hello', 'rust/02-new']);
			expect(loaded.answers.map((r) => r.id)).toEqual(['go/01-hello#0']);
		} finally {
			stopSyncServer();
		}
	});

	test('a saved token is required', async () => {
		const result = await syncProgressWithCompanion('http://127.0.0.1:1', null);
		expect(result.kind).toBe('no-token');
	});

	test('401 maps to unauthorized and leaves local progress alone', async () => {
		const base = startSyncServer();
		try {
			await replaceProgress(exportPayload());
			const result = await syncProgressWithCompanion(base, 'wrong-token-wrong-token');
			expect(result.kind).toBe('unauthorized');
			const loaded = await loadProgress();
			expect(loaded.finished.map((r) => r.id)).toEqual(['go/01-hello']);
		} finally {
			stopSyncServer();
		}
	});

	test('403 maps to origin-not-allowed', async () => {
		const base = startSyncServer();
		try {
			syncServerMode = 'forbidden';
			const result = await syncProgressWithCompanion(base, SYNC_TOKEN);
			expect(result.kind).toBe('origin-not-allowed');
		} finally {
			stopSyncServer();
		}
	});

	test('400 maps to invalid with the companion message', async () => {
		const base = startSyncServer();
		try {
			syncServerMode = 'invalid';
			const result = await syncProgressWithCompanion(base, SYNC_TOKEN);
			expect(result.kind).toBe('invalid');
			if (result.kind === 'invalid') expect(result.message).toContain('not a valid progress export');
		} finally {
			stopSyncServer();
		}
	});

	test('500 maps to server-error with the plain companion message', async () => {
		const base = startSyncServer();
		try {
			syncServerMode = 'error';
			const result = await syncProgressWithCompanion(base, SYNC_TOKEN);
			expect(result.kind).toBe('server-error');
			if (result.kind !== 'server-error') return;
			expect(result.message).toBe('Could not save synced progress.');
			expect(result.message).not.toContain('/');
		} finally {
			stopSyncServer();
		}
	});

	test('a timeout maps to timeout, not unreachable', async () => {
		const originalFetch = globalThis.fetch;
		try {
			for (const name of ['TimeoutError', 'AbortError']) {
				globalThis.fetch = (() =>
					Promise.reject(Object.assign(new Error('aborted'), { name }))) as typeof fetch;
				const result = await syncProgressWithCompanion('http://127.0.0.1:1', SYNC_TOKEN);
				expect(result.kind).toBe('timeout');
				if (result.kind === 'timeout') {
					expect(result.message).toBe('The companion took too long to answer. It may be busy.');
				}
			}
		} finally {
			globalThis.fetch = originalFetch;
		}
	});

	test('an unreachable companion maps to unreachable', async () => {
		const base = startSyncServer();
		const port = syncServer!.port;
		stopSyncServer();
		const result = await syncProgressWithCompanion('http://127.0.0.1:' + port, SYNC_TOKEN);
		expect(result.kind).toBe('unreachable');
	});
});

describe('mergeProgressIntoDb', () => {
	test('merges records, keeps positions and demo pick, and returns counts', async () => {
		await replaceProgress(
			exportPayload({
				finished: {
					'go/01-hello': { finishedAt: LATE, skipped: [], attested: [0], verified: [] },
				},
				answers: { 'go/01-hello#0': { picked: 2, updatedAt: LATE } },
				settings: { reducedMotion: 'full' },
			}),
		);
		await putSettingValue('demo:pick', { track: 'go' });
		await putSettingValue('position:go/01-hello', 4);

		const incoming = exportPayload({
			exportedAt: EARLY,
			finished: {
				'go/01-hello': { finishedAt: EARLY, skipped: [1], attested: [], verified: [] },
				'rust/02-new': { finishedAt: EARLY, skipped: [], attested: [], verified: [] },
			},
			answers: {
				'go/01-hello#0': { picked: 1, updatedAt: EARLY },
				'rust/02-new#1': { picked: 3, updatedAt: EARLY },
			},
			settings: { reducedMotion: 'reduce' },
		});

		const result = await mergeProgressIntoDb(incoming);
		expect(result.counts).toEqual({ finished: 2, answers: 2 });

		const loaded = await loadProgress();
		expect(loaded.finished.map((r) => r.id).sort()).toEqual(['go/01-hello', 'rust/02-new']);
		expect(loaded.finished.find((r) => r.id === 'go/01-hello')).toEqual({
			id: 'go/01-hello',
			finishedAt: LATE,
			skipped: [],
			attested: [0],
			verified: [],
		});
		expect(loaded.answers.find((r) => r.id === 'go/01-hello#0')).toEqual({
			id: 'go/01-hello#0',
			picked: 2,
			updatedAt: LATE,
		});
		expect(loaded.settings.find((s) => s.id === 'reducedMotion')).toEqual({
			id: 'reducedMotion',
			reducedMotion: 'full',
		});
		expect(await getSettingValue('demo:pick')).toEqual({ track: 'go' });
		expect(await getSettingValue('position:go/01-hello')).toBe(4);
	});

	test('writes incoming reducedMotion when the current device has none', async () => {
		await replaceProgress(exportPayload({ settings: {} }));

		const result = await mergeProgressIntoDb(exportPayload());

		expect(result.merged.settings).toEqual({ reducedMotion: 'reduce' });
		const loaded = await loadProgress();
		expect(loaded.settings).toEqual([{ id: 'reducedMotion', reducedMotion: 'reduce' }]);
	});

	test('a failed merge write restores the snapshot and keeps generic settings', async () => {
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
			settings: { reducedMotion: 'reduce' },
		});

		await expect(mergeProgressIntoDb(poisoned)).rejects.toThrow(
			/mergeProgressIntoDb failed; attempted rollback to previous progress/,
		);

		const loaded = await loadProgress();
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

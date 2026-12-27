import { createDB } from 'svelte-idb';
import type { Database } from 'svelte-idb';
import { mergeProgress, progressCounts } from './exportImport';
import type {
	AnswerRecord,
	FinishedRecord,
	ProgressCounts,
	ProgressExport,
	ReducedMotion,
	SettingsRecord,
} from './exportImport';

export type { AnswerRecord, FinishedRecord, ProgressExport, ReducedMotion, SettingsRecord };

export const REDUCED_MOTION_KEY = 'reducedMotion';

export function lessonKey(trackId: string, lessonId: string): string {
	return trackId + '/' + lessonId;
}

export function positionKey(fullLessonKey: string): string {
	return 'position:' + fullLessonKey;
}

export function answerKey(fullLessonKey: string, stepIndex: number): string {
	return fullLessonKey + '#' + stepIndex;
}

type ProgressDatabase = Database<{
	finished: { keyPath: 'id' };
	answers: { keyPath: 'id' };
	settings: { keyPath: 'id' };
}>;

let dbInstance: ProgressDatabase | null = null;

function isBrowser(): boolean {
	return typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
}

function getDb(): ProgressDatabase | null {
	if (!isBrowser()) return null;
	if (!dbInstance) {
		dbInstance = createDB({
			name: 'stepwise',
			version: 2,
			stores: {
				finished: { keyPath: 'id' },
				answers: { keyPath: 'id' },
				settings: { keyPath: 'id' },
			},
			// svelte-idb calls onUpgrade after applySchema in the upgrade
			// transaction. Delete any store outside the current schema and
			// leave the three current stores (names and keyPaths above) intact.
			onUpgrade: (db) => {
				const keep = new Set(['finished', 'answers', 'settings']);
				for (const name of Array.from(db.objectStoreNames)) {
					if (!keep.has(name)) db.deleteObjectStore(name);
				}
			},
		}) as ProgressDatabase;
	}
	return dbInstance;
}

function asRecord<T>(value: unknown): T {
	return value as T;
}

export async function getFinishedRecord(key: string): Promise<FinishedRecord | undefined> {
	const db = getDb();
	if (!db) return undefined;
	const rec = await db.finished.get(key);
	return rec === undefined ? undefined : asRecord<FinishedRecord>(rec);
}

export async function putFinishedRecord(record: FinishedRecord): Promise<void> {
	const db = getDb();
	if (!db) return;
	await db.finished.put(asRecord<Record<string, unknown>>(record));
}

export async function getAnswerRecord(key: string): Promise<AnswerRecord | undefined> {
	const db = getDb();
	if (!db) return undefined;
	const rec = await db.answers.get(key);
	return rec === undefined ? undefined : asRecord<AnswerRecord>(rec);
}

export async function putAnswerRecord(record: AnswerRecord): Promise<void> {
	const db = getDb();
	if (!db) return;
	await db.answers.put(asRecord<Record<string, unknown>>(record));
}

export interface LoadedProgress {
	finished: FinishedRecord[];
	answers: AnswerRecord[];
	settings: SettingsRecord[];
}

export async function loadProgress(): Promise<LoadedProgress> {
	const db = getDb();
	if (!db) return { finished: [], answers: [], settings: [] };
	const [finished, answers, settings] = await Promise.all([
		db.finished.getAll(),
		db.answers.getAll(),
		db.settings.getAll(),
	]);
	return {
		finished: finished as unknown as FinishedRecord[],
		answers: answers as unknown as AnswerRecord[],
		settings: settings as unknown as SettingsRecord[],
	};
}

export async function getReducedMotion(): Promise<ReducedMotion | undefined> {
	const db = getDb();
	if (!db) return undefined;
	const rec = (await db.settings.get(REDUCED_MOTION_KEY)) as unknown as
		| SettingsRecord
		| undefined;
	return rec?.reducedMotion;
}

export async function putReducedMotion(value: ReducedMotion): Promise<void> {
	const db = getDb();
	if (!db) return;
	const record: SettingsRecord = { id: REDUCED_MOTION_KEY, reducedMotion: value };
	await db.settings.put(asRecord<Record<string, unknown>>(record));
}

// Generic settings-store helpers: any JSON-serializable value under any key
// (for example the landing demo pick or a per-lesson step position). These
// records are never exported; serializeProgress reads only reducedMotion.
export async function getSettingValue<T>(key: string): Promise<T | undefined> {
	const db = getDb();
	if (!db) return undefined;
	const rec = (await db.settings.get(key)) as unknown as SettingsRecord | undefined;
	return rec?.value as T | undefined;
}

export async function putSettingValue(key: string, value: unknown): Promise<void> {
	const db = getDb();
	if (!db) return;
	const record: SettingsRecord = { id: key, value };
	await db.settings.put(asRecord<Record<string, unknown>>(record));
}

export async function deleteSettingValue(key: string): Promise<void> {
	const db = getDb();
	if (!db) return;
	await db.settings.delete(key);
}

export async function probeStorage(): Promise<boolean> {
	const key = '__saving_probe__';
	const value = 'ok';
	try {
		await putSettingValue(key, value);
		const readBack = await getSettingValue<string>(key);
		const matches = readBack === value;
		await deleteSettingValue(key);
		return matches;
	} catch {
		return false;
	}
}

const CONTENT_CACHE_PREFIX = 'contentSync:';

export async function clearProgress(): Promise<void> {
	const db = getDb();
	if (!db) return;
	await db.finished.clear();
	await db.answers.clear();
	const settings = (await db.settings.getAll()) as unknown as SettingsRecord[];
	for (const record of settings) {
		if (typeof record?.id === 'string' && record.id.startsWith(CONTENT_CACHE_PREFIX)) continue;
		await db.settings.delete(record.id);
	}
}

async function writeProgressData(data: ProgressExport): Promise<void> {
	for (const [id, value] of Object.entries(data.finished)) {
		await putFinishedRecord({ id, ...value });
	}
	for (const [id, value] of Object.entries(data.answers)) {
		await putAnswerRecord({ id, ...value });
	}
	if (data.settings.reducedMotion !== undefined) {
		await putReducedMotion(data.settings.reducedMotion);
	}
}

// Raw settings write for rollback: puts the snapshot record unchanged, so
// generic settings (demo pick, position records) and reducedMotion survive
// a failed import. putSettingValue cannot be used here because it rebuilds
// the record as { id, value } and would drop the reducedMotion field.
async function putSettingsRecord(record: SettingsRecord): Promise<void> {
	const db = getDb();
	if (!db) return;
	await db.settings.put(asRecord<Record<string, unknown>>(record));
}

async function writeSnapshot(snapshot: LoadedProgress): Promise<void> {
	for (const record of snapshot.finished) {
		await putFinishedRecord(record);
	}
	for (const record of snapshot.answers) {
		await putAnswerRecord(record);
	}
	for (const record of snapshot.settings) {
		await putSettingsRecord(record);
	}
}

export async function replaceProgress(data: ProgressExport): Promise<void> {
	const db = getDb();
	if (!db) return;
	// Snapshot the raw records from all three stores first, generic settings
	// included. On any write failure, attempt a best-effort rollback that
	// rewrites those raw records, then throw a named error. IndexedDB has no
	// cross-store transaction here, so rollback is best effort and documented
	// as such; the thrown error names replaceProgress. On success the import
	// replaces current progress and generic settings are reset, because
	// clearProgress clears finished/answers and non-content settings, and only
	// the imported reducedMotion is written back (see the import confirm copy
	// on the home page). contentSync:* cache keys survive.
	const snapshot = await loadProgress();
	try {
		await clearProgress();
		await writeProgressData(data);
	} catch (err) {
		try {
			await clearProgress();
			await writeSnapshot(snapshot);
		} catch { /* best-effort rollback failed too; original error still reported */ }
		throw new Error('replaceProgress failed; attempted rollback to previous progress: ' + (err instanceof Error ? err.message : String(err)));
	}
}

function toProgressExport(loaded: LoadedProgress): ProgressExport {
	const finished: ProgressExport['finished'] = {};
	for (const record of loaded.finished) {
		const { id, ...value } = record;
		finished[id] = value;
	}
	const answers: ProgressExport['answers'] = {};
	for (const record of loaded.answers) {
		const { id, ...value } = record;
		answers[id] = value;
	}
	const settings: ProgressExport['settings'] = {};
	const motion = loaded.settings.find((s) => s.id === REDUCED_MOTION_KEY)?.reducedMotion;
	if (motion !== undefined) settings.reducedMotion = motion;
	return {
		schema: 1,
		exportedAt: new Date().toISOString(),
		finished,
		answers,
		settings,
	};
}

export interface MergeProgressResult {
	merged: ProgressExport;
	counts: ProgressCounts;
}

// Union merge: newer finished/answer records from either side win, and only
// those two stores plus reducedMotion are written. Demo pick and lesson
// position records stay untouched. On a write failure, finished/answers are
// restored from the snapshot and settings are put back unchanged.
export async function mergeProgressIntoDb(incoming: ProgressExport): Promise<MergeProgressResult> {
	const db = getDb();
	const snapshot = await loadProgress();
	const merged = mergeProgress(toProgressExport(snapshot), incoming);
	const counts = progressCounts(merged);
	if (!db) return { merged, counts };
	try {
		for (const [id, value] of Object.entries(merged.finished)) {
			await putFinishedRecord({ id, ...value });
		}
		for (const [id, value] of Object.entries(merged.answers)) {
			await putAnswerRecord({ id, ...value });
		}
		if (merged.settings.reducedMotion !== undefined) {
			await putReducedMotion(merged.settings.reducedMotion);
		}
	} catch (err) {
		try {
			await db.finished.clear();
			await db.answers.clear();
			await writeSnapshot(snapshot);
			if (!snapshot.settings.some((s) => s.id === REDUCED_MOTION_KEY)) {
				await db.settings.delete(REDUCED_MOTION_KEY);
			}
		} catch { /* best-effort rollback failed too; original error still reported */ }
		throw new Error('mergeProgressIntoDb failed; attempted rollback to previous progress: ' + (err instanceof Error ? err.message : String(err)));
	}
	return { merged, counts };
}

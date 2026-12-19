import { readdir, readFile, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isInsideRootRealpath, readTargetEscapesRoot } from './pathSafety';
import type { Lesson, Module, Track } from './types';

const root = () => join(process.cwd(), 'content');

export const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export function assertValidId(id: string, label: string): void {
	if (!ID_PATTERN.test(id)) throw new Error('invalid ' + label + ' id: ' + id);
}

async function assertInsideContentRoot(path: string): Promise<void> {
	const rootReal = await realpath(root());
	const parentReal = await realpath(dirname(path));
	if (!isInsideRootRealpath(rootReal, parentReal)) {
		throw new Error('path escapes content root: ' + path);
	}
	// F3: a lesson/track/module file that is itself a symlink pointing
	// outside the root must not be opened either, even though its parent
	// directory realpath is inside. Same error shape as the parent check:
	// listTracks ignores such a file, getRawLesson reports it as a parse
	// error, and getTrack/getModule/getLesson propagate it to the route's
	// existing exists-but-unreadable handling (no 404/500 change for
	// non-symlink cases, and no outside content is served).
	if (await readTargetEscapesRoot(rootReal, path)) {
		throw new Error('path escapes content root: ' + path);
	}
}

async function readJson<T>(path: string): Promise<T> {
	await assertInsideContentRoot(path);
	const text = await readFile(path, 'utf8');
	return JSON.parse(text) as T;
}

export async function listTracks(): Promise<Track[]> {
	const ids = (await readdir(root(), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
	const tracks: Track[] = [];
	for (const id of ids.sort()) {
		try { tracks.push(await readJson<Track>(join(root(), id, 'track.json'))); } catch { /* track folder without track.json is ignored until M2 checker flags it */ }
	}
	return tracks;
}

export function getTrack(id: string): Promise<Track> {
	assertValidId(id, 'track');
	return readJson<Track>(join(root(), id, 'track.json'));
}

// Track README (imported install and runner notes) shown on the track page
// under "Install and runner setup". Missing, empty, or unreadable means no
// card, never a page error. Capped at the same 200 KB the importer accepts.
export async function getTrackReadme(id: string): Promise<string | null> {
	assertValidId(id, 'track');
	try {
		const path = join(root(), id, 'README.md');
		await assertInsideContentRoot(path);
		const text = await readFile(path, 'utf8');
		return text.trim() ? text.slice(0, 200 * 1024) : null;
	} catch {
		return null;
	}
}

export function getModule(trackId: string, moduleId: string): Promise<Module> {
	assertValidId(trackId, 'track');
	assertValidId(moduleId, 'module');
	return readJson<Module>(join(root(), trackId, 'modules', moduleId, 'module.json'));
}

export async function getRawLesson(
	trackId: string,
	lessonId: string
): Promise<{ raw: unknown; parseError: string | null }> {
	assertValidId(trackId, 'track');
	assertValidId(lessonId, 'lesson');
	const track = await getTrack(trackId);
	for (const moduleId of track.modules) {
		const mod = await getModule(trackId, moduleId);
		if (mod.lessons.includes(lessonId)) {
			const filePath = join(root(), trackId, 'modules', moduleId, 'lessons', lessonId + '.json');
			try {
				await assertInsideContentRoot(filePath);
				const text = await readFile(filePath, 'utf8');
				return { raw: JSON.parse(text) as unknown, parseError: null };
			} catch (err) {
				return { raw: null, parseError: err instanceof Error ? err.message : String(err) };
			}
		}
	}
	throw new Error('lesson not found: ' + trackId + '/' + lessonId);
}

export async function getLesson(trackId: string, lessonId: string): Promise<{ lesson: Lesson; module: Module }> {
	assertValidId(trackId, 'track');
	assertValidId(lessonId, 'lesson');
	const track = await getTrack(trackId);
	for (const moduleId of track.modules) {
		const mod = await getModule(trackId, moduleId);
		if (mod.lessons.includes(lessonId)) {
			const lesson = await readJson<Lesson>(join(root(), trackId, 'modules', moduleId, 'lessons', lessonId + '.json'));
			return { lesson, module: mod };
		}
	}
	throw new Error('lesson not found: ' + trackId + '/' + lessonId);
}

export interface LessonMeta {
	trackId: string;
	moduleId: string;
	lessonId: string;
	title: string;
	minutes: number;
	conceptId: string;
	probe?: boolean;
	prerequisites: string[];
}

export interface ConceptMeta {
	trackId: string;
	moduleId: string;
	conceptId: string;
	title: string;
	prerequisites: string[];
	probeLessonId?: string;
}

export interface SearchIndexEntry {
	lessonKey: string;
	trackId: string;
	trackTitle: string;
	lessonId: string;
	title: string;
	moduleId: string;
	moduleTitle: string;
	moduleOutcome: string;
	conceptId: string;
	conceptTitle: string;
	minutes: number;
	snippet: string;
	say: string;
}

async function readLessonFile(trackId: string, moduleId: string, lessonId: string): Promise<Lesson> {
	assertValidId(trackId, 'track');
	assertValidId(moduleId, 'module');
	assertValidId(lessonId, 'lesson');
	return readJson<Lesson>(join(root(), trackId, 'modules', moduleId, 'lessons', lessonId + '.json'));
}

// Optional prelisted tracks (F14): callers that already listed tracks in
// the same call chain (stats) pass them in so the directory is not listed
// twice. No result is cached across calls: a companion import can add a
// track while this server runs, and a stale list would hide it.
export async function listAllLessons(prelistedTracks?: Track[]): Promise<Array<{ track: Track; module: Module; lesson: Lesson }>> {
	const tracks = prelistedTracks ?? (await listTracks());
	const out: Array<{ track: Track; module: Module; lesson: Lesson }> = [];
	for (const track of tracks) {
		for (const moduleId of track.modules) {
			const mod = await getModule(track.id, moduleId);
			for (const lessonId of mod.lessons) {
				const lesson = await readLessonFile(track.id, moduleId, lessonId);
				out.push({ track, module: mod, lesson });
			}
		}
	}
	return out;
}

export async function getTrackCatalog(
	trackId: string
): Promise<{ track: Track; modules: Module[]; lessons: LessonMeta[]; concepts: ConceptMeta[]; readme: string | null }> {
	assertValidId(trackId, 'track');
	const track = await getTrack(trackId);
	const modules: Module[] = [];
	const lessons: LessonMeta[] = [];
	const concepts: ConceptMeta[] = [];
	for (const moduleId of track.modules) {
		const mod = await getModule(trackId, moduleId);
		modules.push(mod);
		for (const c of mod.concepts) {
			concepts.push({ trackId, moduleId: mod.id, conceptId: c.id, title: c.title, prerequisites: c.prerequisites, probeLessonId: c.probeLessonId });
		}
		for (const lessonId of mod.lessons) {
			const lesson = await readLessonFile(trackId, moduleId, lessonId);
			lessons.push({
				trackId,
				moduleId: mod.id,
				lessonId: lesson.id,
				title: lesson.title,
				minutes: lesson.minutes,
				conceptId: lesson.concept,
				probe: lesson.probe,
				prerequisites: lesson.prerequisites,
			});
		}
	}
	return { track, modules, lessons, concepts, readme: await getTrackReadme(trackId) };
}

export async function getConceptData(
	trackId: string,
	conceptId: string
): Promise<{ track: Track; concept: ConceptMeta; lessons: Array<{ lesson: Lesson; module: Module }> }> {
	assertValidId(trackId, 'track');
	assertValidId(conceptId, 'concept');
	const catalog = await getTrackCatalog(trackId);
	const concept = catalog.concepts.find((c) => c.conceptId === conceptId);
	if (!concept) throw new Error('concept not found: ' + trackId + '/' + conceptId);
	const lessons: Array<{ lesson: Lesson; module: Module }> = [];
	for (const mod of catalog.modules) {
		for (const lessonId of mod.lessons) {
			const lesson = await readLessonFile(trackId, mod.id, lessonId);
			if (lesson.concept === conceptId) lessons.push({ lesson, module: mod });
		}
	}
	return { track: catalog.track, concept, lessons };
}

export async function buildSearchIndex(): Promise<SearchIndexEntry[]> {
	const all = await listAllLessons();
	return all.map(({ track, module: mod, lesson }) => {
		const concept = mod.concepts.find((c) => c.id === lesson.concept);
		const firstSay = lesson.steps[0]?.say ?? '';
		return {
			lessonKey: track.id + '/' + lesson.id,
			trackId: track.id,
			trackTitle: track.title,
			lessonId: lesson.id,
			title: lesson.title,
			moduleId: mod.id,
			moduleTitle: mod.title,
			moduleOutcome: mod.outcome,
			conceptId: lesson.concept,
			conceptTitle: concept?.title ?? lesson.concept,
			minutes: lesson.minutes,
			snippet: firstSay.length > 200 ? firstSay.slice(0, 200) + '…' : firstSay,
			say: lesson.steps.map((s) => s.say).join(' '),
		};
	});
}

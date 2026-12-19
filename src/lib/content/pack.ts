import { lessonSchema, moduleSchema, trackSchema, v } from './schema';

export interface PackFile {
	path: string;
	content: string;
}

export type ParsePackResult = { ok: true; files: PackFile[] } | { ok: false; error: string };

const KEBAB_RE = /^[a-z0-9][a-z0-9-]*$/;
const MAX_FILES = 1000;
const MAX_FILE_CHARS = 1024 * 1024;
const MAX_README_CHARS = 200 * 1024;

function isRecord(x: unknown): x is Record<string, unknown> {
	return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function isKebab(x: unknown): x is string {
	return typeof x === 'string' && x.length >= 1 && x.length <= 80 && KEBAB_RE.test(x);
}

function issueAt(issues: ReadonlyArray<{ path?: ReadonlyArray<{ key: unknown }>; message: string }>): string {
	const issue = issues[0];
	if (!issue) return '(root)';
	const at = issue.path?.map((p) => String(p.key)).join('.') || '(root)';
	return at + ': ' + issue.message;
}

// Cheap sniff for the dashboard file picker: the caller has already loaded
// the file text, so a regex scan over it is fine. Intentionally no size
// bound: a valid pack over 4 MB (total pack text, each expanded file still
// under the 1 MB cap) must still sniff as a pack instead of falling through
// to loose-file validation. Full validation (including the caps) is
// parsePack's job.
export function isPackJson(text: string): boolean {
	if (!text) return false;
	const trimmed = text.trimStart();
	if (!trimmed.startsWith('{')) return false;
	return /"kind"\s*:\s*"stepwise-pack"/.test(text);
}

interface ValidatedModule {
	// module.json object exactly as written to disk (lessons are id strings).
	moduleJson: Record<string, unknown>;
	lessons: Array<Record<string, unknown>>;
	id: string;
}

interface ValidatedPack {
	track: Record<string, unknown>;
	trackId: string;
	trackReadme?: string;
	modules: ValidatedModule[];
}

function validatePack(root: unknown): { ok: true; pack: ValidatedPack } | { ok: false; error: string } {
	if (!isRecord(root)) return { ok: false, error: 'Pack root must be a JSON object.' };
	if (root.kind !== 'stepwise-pack') {
		return {
			ok: false,
			error: 'Pack kind must be "stepwise-pack" (got ' + JSON.stringify(root.kind ?? null) + ').'
		};
	}
	if (root.schema !== 1) {
		return { ok: false, error: 'Pack schema must be 1 (got ' + JSON.stringify(root.schema ?? null) + ').' };
	}
	if (!isRecord(root.track)) {
		return { ok: false, error: 'Pack track is missing or is not an object; include the full track.json object as "track".' };
	}
	const trackResult = v.safeParse(trackSchema, root.track);
	if (!trackResult.success) {
		return { ok: false, error: 'Pack track invalid at ' + issueAt(trackResult.issues) + '.' };
	}
	const track = root.track;
	const trackId = track.id as string;
	if (!isKebab(trackId)) {
		return {
			ok: false,
			error: 'Pack track.id "' + String(track.id) + '" must be kebab-case (lowercase letters, digits, and hyphens, starting with a letter or digit).'
		};
	}
	const trackModules = track.modules as string[];
	const seenTrackModules = new Set<string>();
	for (const mid of trackModules) {
		if (seenTrackModules.has(mid)) {
			return { ok: false, error: 'Pack track.modules contains duplicate module id "' + mid + '".' };
		}
		seenTrackModules.add(mid);
	}
	let trackReadme: string | undefined;
	if (root.trackReadme !== undefined) {
		if (typeof root.trackReadme !== 'string') {
			return { ok: false, error: 'Pack trackReadme must be a string.' };
		}
		if (root.trackReadme.length > MAX_README_CHARS) {
			return {
				ok: false,
			error: 'Pack trackReadme is over 200 KB (' + root.trackReadme.length + ' characters); shorten it or drop it.'
			};
		}
		trackReadme = root.trackReadme;
	}
	if (!Array.isArray(root.modules)) {
		return { ok: false, error: 'Pack modules must be an array of module objects.' };
	}
	const seenModules = new Set<string>();
	const modules: ValidatedModule[] = [];
	for (let mi = 0; mi < root.modules.length; mi++) {
		const raw = root.modules[mi];
		if (!isRecord(raw)) {
			return { ok: false, error: 'Pack module at index ' + mi + ' must be an object.' };
		}
		const mid = raw.id;
		if (!isKebab(mid)) {
			return {
				ok: false,
				error:
					'Pack module at index ' +
					mi +
					' has id ' +
					JSON.stringify(mid ?? null) +
					'; module ids must be kebab-case (lowercase letters, digits, and hyphens, starting with a letter or digit).'
			};
		}
		if (seenModules.has(mid)) {
			return { ok: false, error: 'Pack contains duplicate module id "' + mid + '".' };
		}
		seenModules.add(mid);
		if (!seenTrackModules.has(mid)) {
			return {
				ok: false,
				error:
					'Pack module "' +
					mid +
					'" is not listed in track.modules; add "' +
					mid +
					'" to track.modules (the full ordered list) or remove the module from the pack.'
			};
		}
		if (!Array.isArray(raw.lessons)) {
			return {
				ok: false,
				error: 'Pack module "' + mid + '" lessons must be an array of full lesson objects.'
			};
		}
		const lessonIds: string[] = [];
		const seenLessons = new Set<string>();
		const lessons: Array<Record<string, unknown>> = [];
		for (let li = 0; li < raw.lessons.length; li++) {
			const lesson = raw.lessons[li];
			const label =
				isRecord(lesson) && typeof lesson.id === 'string'
					? 'Pack module "' + mid + '" lesson at index ' + li + ' ("' + lesson.id + '")'
					: 'Pack module "' + mid + '" lesson at index ' + li;
			if (!isRecord(lesson)) {
				return { ok: false, error: label + ' must be a full lesson object.' };
			}
			const lid = lesson.id as unknown;
			if (!isKebab(lid)) {
				return {
					ok: false,
					error: label + ' has id ' + JSON.stringify(lid ?? null) + '; lesson ids must be kebab-case.'
				};
			}
			if (seenLessons.has(lid)) {
				return {
					ok: false,
					error: 'Pack module "' + mid + '" contains duplicate lesson id "' + lid + '".'
				};
			}
			seenLessons.add(lid);
			const lr = v.safeParse(lessonSchema, lesson);
			if (!lr.success) {
				return { ok: false, error: label + ' invalid at ' + issueAt(lr.issues) + '.' };
			}
			lessonIds.push(lid);
			lessons.push(lesson);
		}
		let resolvedLessons = lessonIds;
		if (raw.lessonIds !== undefined) {
			if (!Array.isArray(raw.lessonIds)) {
				return {
					ok: false,
					error: 'Pack module "' + mid + '" lessonIds must be an array of lesson id strings.'
				};
			}
			const seen = new Set<string>();
			for (let li = 0; li < raw.lessonIds.length; li++) {
				const lid = raw.lessonIds[li];
				if (!isKebab(lid)) {
					return {
						ok: false,
						error:
							'Pack module "' +
							mid +
							'" lessonIds at index ' +
							li +
							' is ' +
							JSON.stringify(lid ?? null) +
							'; lesson ids must be kebab-case.'
					};
				}
				if (seen.has(lid)) {
					return {
						ok: false,
						error: 'Pack module "' + mid + '" lessonIds contains duplicate lesson id "' + lid + '".'
					};
				}
				seen.add(lid);
			}
			for (const lid of lessonIds) {
				if (!seen.has(lid)) {
					return {
						ok: false,
						error:
							'Pack module "' +
							mid +
							'" lessonIds does not include lesson object "' +
							lid +
							'"; lessonIds must list every lesson object id (it is the full module lessons list).'
					};
				}
			}
			resolvedLessons = raw.lessonIds as string[];
		}
		const moduleJsonCandidate: Record<string, unknown> = {
			schema: raw.schema,
			id: raw.id,
			title: raw.title,
			outcome: raw.outcome,
			concepts: raw.concepts,
			lessons: resolvedLessons
		};
		const mr = v.safeParse(moduleSchema, moduleJsonCandidate);
		if (!mr.success) {
			return { ok: false, error: 'Pack module "' + mid + '" invalid at ' + issueAt(mr.issues) + '.' };
		}
		modules.push({ moduleJson: moduleJsonCandidate, lessons, id: mid });
	}
	const pack: ValidatedPack = { track, trackId, modules };
	if (trackReadme !== undefined) pack.trackReadme = trackReadme;
	return { ok: true, pack };
}

function filesFromPack(pack: ValidatedPack): PackFile[] {
	const files: PackFile[] = [];
	const json = (obj: unknown): string => JSON.stringify(obj, null, 2) + '\n';
	files.push({ path: pack.trackId + '/track.json', content: json(pack.track) });
	if (pack.trackReadme !== undefined) {
		files.push({ path: pack.trackId + '/README.md', content: pack.trackReadme });
	}
	for (const mod of pack.modules) {
		files.push({
			path: pack.trackId + '/modules/' + mod.id + '/module.json',
			content: json(mod.moduleJson)
		});
		for (const lesson of mod.lessons) {
			files.push({
				path: pack.trackId + '/modules/' + mod.id + '/lessons/' + String(lesson.id) + '.json',
				content: json(lesson)
			});
		}
	}
	return files;
}

// Shared expanded-file caps for parsePack and expandPack, so both enforce
// the same limits with the same named messages. Returns the error string, or
// null when the expanded set is within caps.
function assertCaps(files: PackFile[], noun: 'Pack' | 'Import' = 'Pack'): string | null {
	if (files.length > MAX_FILES) {
		return noun === 'Import'
			? 'Import expands to ' + files.length + ' files, over the 1000-file limit; split the import (one module per paste).'
			: 'Pack expands to ' + files.length + ' files, over the 1000-file limit; split the pack (one module per pack file).';
	}
	for (const f of files) {
		if (f.content.length > MAX_FILE_CHARS) {
			return noun === 'Import'
				? 'Import file "' + f.path + '" is over 1 MB (' + f.content.length + ' characters); split or shrink that file.'
				: 'Pack file "' + f.path + '" is over 1 MB (' + f.content.length + ' characters); split or shrink that file.';
		}
	}
	return null;
}

// Expand a parsed pack object into the files it writes under the content root.
// Throws an Error with a named message when the pack is invalid or over the
// expanded-file caps (same messages parsePack returns). Pure: no filesystem,
// no app imports.
export function expandPack(pack: unknown): PackFile[] {
	const result = validatePack(pack);
	if (!result.ok) throw new Error(result.error);
	const files = filesFromPack(result.pack);
	const capError = assertCaps(files);
	if (capError) throw new Error(capError);
	return files;
}

export function parsePack(text: string): ParsePackResult {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch (err) {
		return {
			ok: false,
			error: 'Pack is not valid JSON: ' + (err instanceof Error ? err.message : String(err))
		};
	}
	const result = validatePack(parsed);
	if (!result.ok) return result;
	const files = filesFromPack(result.pack);
	const capError = assertCaps(files);
	if (capError) return { ok: false, error: capError };
	return { ok: true, files };
}

export type ResolveSingleResult = { ok: true; files: PackFile[] } | { ok: false; error: string };

export interface PasteCatalogLesson {
	trackId: string;
	moduleId: string;
	lessonId: string;
	conceptId: string;
}

export interface PasteCatalogModuleFile {
	schema: number;
	id: string;
	title: string;
	outcome: string;
	concepts: Array<{ id: string; title: string; prerequisites: string[]; probeLessonId?: string }>;
	lessons: string[];
	[key: string]: unknown;
}

export interface PasteCatalogModule {
	trackId: string;
	moduleId: string;
	conceptIds: string[];
	lessonIds: string[];
	module: PasteCatalogModuleFile;
}

export interface PasteCatalogTrackFile {
	schema: number;
	id: string;
	title: string;
	languageVersion: string;
	profile: string;
	modules: string[];
	[key: string]: unknown;
}

export interface PasteCatalogTrack {
	trackId: string;
	moduleIds: string[];
	trackFile: PasteCatalogTrackFile;
}

export interface PasteCatalog {
	lessons: PasteCatalogLesson[];
	modules: PasteCatalogModule[];
	tracks: PasteCatalogTrack[];
}

export type PasteSelectedModule = { trackId: string; moduleId: string } | 'new-module' | null | undefined;

function isSpecificModule(sel: PasteSelectedModule): sel is { trackId: string; moduleId: string } {
	return typeof sel === 'object' && sel !== null;
}

function conceptIdsOf(m: PasteCatalogModule): string[] {
	if (Array.isArray(m.conceptIds)) return m.conceptIds;
	const concepts = (m.module as { concepts?: unknown } | undefined)?.concepts;
	if (Array.isArray(concepts)) return concepts.filter(isRecord).map((c) => String(c.id));
	return [];
}

function lessonIdsOf(m: PasteCatalogModule): string[] {
	const lessons = (m.module as { lessons?: unknown } | undefined)?.lessons;
	if (Array.isArray(lessons)) return lessons as string[];
	return Array.isArray(m.lessonIds) ? m.lessonIds : [];
}

function filesForNewLesson(
	parsed: unknown,
	catalog: PasteCatalog,
	target: PasteCatalogModule
): PackFile[] {
	const lessonId = (parsed as { id: string }).id;
	const concept = (parsed as { concept: string }).concept;
	const currentLessons = [...lessonIdsOf(target)];
	let insertAt = currentLessons.length;
	for (let i = currentLessons.length - 1; i >= 0; i--) {
		const lid = currentLessons[i];
		const entry = (catalog.lessons ?? []).find(
			(l) => l.trackId === target.trackId && l.moduleId === target.moduleId && l.lessonId === lid
		);
		if (entry && entry.conceptId === concept) {
			insertAt = i + 1;
			break;
		}
	}
	const newLessons = [...currentLessons];
	newLessons.splice(insertAt, 0, lessonId);
	const updatedModule = { ...target.module, lessons: newLessons };
	return [
		{
			path: target.trackId + '/modules/' + target.moduleId + '/lessons/' + lessonId + '.json',
			content: JSON.stringify(parsed, null, 2) + '\n'
		},
		{
			path: target.trackId + '/modules/' + target.moduleId + '/module.json',
			content: JSON.stringify(updatedModule, null, 2) + '\n'
		}
	];
}

// Resolve one pasted lesson JSON. An existing lesson id updates its one
// file; a new lesson id derives its module registration: the updated
// module.json is staged alongside the lesson file, inserted after the
// last lesson in that module teaching the same concept. Pure: no
// filesystem, no app imports.
export function parseSingleLessonPaste(
	text: string,
	catalog: PasteCatalog,
	selectedTrackId?: string | null,
	selectedModule?: PasteSelectedModule
): ResolveSingleResult {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch (err) {
		return {
			ok: false,
			error: 'That is not valid JSON: ' + (err instanceof Error ? err.message : String(err))
		};
	}
	const result = v.safeParse(lessonSchema, parsed);
	if (!result.success) {
		return { ok: false, error: 'That lesson JSON is invalid at ' + issueAt(result.issues) + '.' };
	}
	const id = (parsed as { id: string }).id;
	const concept = (parsed as { concept: string }).concept;
	const catalogLessons = catalog.lessons ?? [];
	const candidates = catalogLessons.filter((c) => c.lessonId === id);
	if (candidates.length > 0) {
		const chosen =
			candidates.find((c) => c.trackId === selectedTrackId) ??
			(candidates.length === 1 ? candidates[0] : undefined);
		if (!chosen) {
			return {
				ok: false,
				error:
					'Lesson "' +
					id +
					'" exists in ' +
					candidates.map((c) => c.trackId).join(', ') +
					'. Pick its track, then paste again.'
			};
		}
		if (
			isSpecificModule(selectedModule) &&
			(selectedModule.trackId !== chosen.trackId || selectedModule.moduleId !== chosen.moduleId)
		) {
			return {
				ok: false,
				error:
					'Lesson "' +
					id +
					'" already belongs to module "' +
					chosen.moduleId +
					'" in track "' +
					chosen.trackId +
					'". Clear the module picker to update it there.'
			};
		}
		if (selectedModule === 'new-module') {
			return {
				ok: false,
				error:
					'Lesson "' + id + '" already exists in module "' + chosen.moduleId + '". Pick that module or Auto to update it.'
			};
		}
		return {
			ok: true,
			files: [
				{
					path: chosen.trackId + '/modules/' + chosen.moduleId + '/lessons/' + id + '.json',
					content: JSON.stringify(parsed, null, 2) + '\n'
				}
			]
		};
	}
	if (selectedModule === 'new-module') {
		return {
			ok: false,
			error:
				'A single lesson cannot start a module. Paste a module JSON with full lesson objects to add a module, or pick the module this lesson belongs to.'
		};
	}
	if (isSpecificModule(selectedModule)) {
		const target = (catalog.modules ?? []).find(
			(m) => m.trackId === selectedModule.trackId && m.moduleId === selectedModule.moduleId
		);
		if (!target || !conceptIdsOf(target).includes(concept)) {
			return {
				ok: false,
				error:
					'Module "' +
					selectedModule.moduleId +
					'" does not teach concept "' +
					concept +
					'". Pick Auto or a module that teaches it, then paste again.'
			};
		}
		return { ok: true, files: filesForNewLesson(parsed, catalog, target) };
	}
	let pool = (catalog.modules ?? []).filter((m) => conceptIdsOf(m).includes(concept));
	if (selectedTrackId) pool = pool.filter((m) => m.trackId === selectedTrackId);
	if (pool.length === 1) {
		return { ok: true, files: filesForNewLesson(parsed, catalog, pool[0]) };
	}
	if (pool.length === 0) {
		if (selectedTrackId) {
			return {
				ok: false,
				error:
					'No module in track "' +
					selectedTrackId +
					'" teaches concept "' +
					concept +
					'". Pick another track, clear the track picker, or add the lesson with a full pack.'
			};
		}
		return {
			ok: false,
			error:
				'Concept "' +
				concept +
				'" is not taught by any module yet. Add a module that teaches it with a new-module paste, or use a full pack.'
		};
	}
	return {
		ok: false,
		error:
			'Concept "' +
			concept +
			'" is taught in more than one module (' +
			pool.map((m) => m.trackId + '/' + m.moduleId).join(', ') +
			'). Pick the module, or add this lesson with a stepwise-add paste naming the exact module.'
	};
}

function moduleSchemaError(value: unknown): string {
	const r = v.safeParse(moduleSchema, value);
	if (r.success) return 'That module JSON is invalid at (root): wrong shape.';
	return 'That module JSON is invalid at ' + issueAt(r.issues) + '.';
}

// Resolve one pasted module.json. An existing module id with lesson id
// strings updates its one file. A new module id with full lesson objects
// stages the module file, each lesson file, and the updated track.json
// with the new id appended to modules. Pure: no filesystem, no app imports.
export function parseSingleModulePaste(
	text: string,
	catalog: PasteCatalog,
	selectedTrackId?: string | null,
	selectedModule?: PasteSelectedModule
): ResolveSingleResult {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch (err) {
		return {
			ok: false,
			error: 'That is not valid JSON: ' + (err instanceof Error ? err.message : String(err))
		};
	}
	if (!isRecord(parsed)) {
		return { ok: false, error: moduleSchemaError(parsed) };
	}
	let effectiveSelectedTrackId: string | null | undefined = selectedTrackId ?? undefined;
	if (typeof parsed.track === 'string') {
		effectiveSelectedTrackId = selectedTrackId ?? parsed.track;
		const rest = { ...parsed };
		delete rest.track;
		parsed = rest;
	}
	const parsedRecord = parsed as Record<string, unknown>;
	if (typeof parsedRecord.id !== 'string') {
		return { ok: false, error: moduleSchemaError(parsed) };
	}
	const id = parsedRecord.id;
	const candidates = (catalog.modules ?? []).filter((c) => c.moduleId === id);
	const lessonsRaw = parsedRecord.lessons;
	if (!Array.isArray(lessonsRaw)) {
		return { ok: false, error: moduleSchemaError(parsed) };
	}
	if (lessonsRaw.length === 0 && candidates.length === 0) {
		return {
			ok: false,
			error:
				'A new module paste must include its lesson objects. Paste the module JSON with full lesson objects, or use a full pack.'
		};
	}
	const hasString = lessonsRaw.some((x) => typeof x === 'string');
	const hasObject = lessonsRaw.some((x) => isRecord(x));
	const hasOther = lessonsRaw.some((x) => typeof x !== 'string' && !isRecord(x));
	if (hasString && hasObject) {
		return {
			ok: false,
			error: 'Module lessons must be all lesson ids (existing module) or all full lesson objects (new module).'
		};
	}
	if (hasOther) {
		return { ok: false, error: moduleSchemaError(parsed) };
	}
	if (hasObject) {
		if (candidates.length > 0) {
			return {
				ok: false,
				error:
					'Module "' +
					id +
					'" already exists in ' +
					candidates.map((c) => c.trackId).join(', ') +
					'. Paste its module.json with lesson ids to update it, or paste one lesson at a time.'
			};
		}
		if (isSpecificModule(selectedModule)) {
			return {
				ok: false,
				error:
					'You picked existing module "' +
					selectedModule.moduleId +
					'", but this paste creates new module "' +
					id +
					'". Pick Add new module or Auto, then paste again.'
			};
		}
		const tracks = catalog.tracks ?? [];
		let chosenTrack: PasteCatalogTrack | undefined;
		if (effectiveSelectedTrackId) chosenTrack = tracks.find((t) => t.trackId === effectiveSelectedTrackId);
		else if (tracks.length === 1) chosenTrack = tracks[0];
		if (!chosenTrack) {
			return {
				ok: false,
				error: 'Pick the track for new module "' + id + '", then paste again.'
			};
		}
		const chosenTrackId = chosenTrack.trackId;
		const lessonIds: string[] = [];
		for (let i = 0; i < lessonsRaw.length; i++) {
			const lesson = lessonsRaw[i] as Record<string, unknown>;
			const lr = v.safeParse(lessonSchema, lesson);
			if (!lr.success) {
				const lidLabel = typeof lesson.id === 'string' ? lesson.id : '?';
				return {
					ok: false,
					error:
						'Lesson at index ' + i + ' ("' + lidLabel + '") in module paste is invalid at ' + issueAt(lr.issues) + '.'
				};
			}
			lessonIds.push(lesson.id as string);
		}
		const seen = new Set<string>();
		for (const lid of lessonIds) {
			if (seen.has(lid)) {
				return { ok: false, error: 'Module paste contains duplicate lesson id "' + lid + '".' };
			}
			seen.add(lid);
		}
		const conceptIds: string[] = Array.isArray(parsedRecord.concepts)
			? parsedRecord.concepts.filter(isRecord).map((c) => c.id).filter((x): x is string => typeof x === 'string')
			: [];
		for (let i = 0; i < lessonsRaw.length; i++) {
			const lesson = lessonsRaw[i] as Record<string, unknown>;
			const lid = lesson.id as string;
			const concept = lesson.concept as string;
			if (!conceptIds.includes(concept)) {
				return {
					ok: false,
					error: 'Lesson "' + lid + '" has concept "' + concept + '" which is not in this module\'s concepts.'
				};
			}
		}
		for (const lid of lessonIds) {
			const existing = (catalog.lessons ?? []).find(
				(l) => l.trackId === chosenTrackId && l.lessonId === lid
			);
			if (existing) {
				return {
					ok: false,
					error:
						'Lesson "' +
						lid +
						'" already exists in track "' +
						chosenTrackId +
						'" (module "' +
						existing.moduleId +
						'"). Paste it alone to update it.'
				};
			}
		}
		const moduleCandidate: Record<string, unknown> = { ...parsedRecord, lessons: lessonIds };
		const mr = v.safeParse(moduleSchema, moduleCandidate);
		if (!mr.success) {
			return { ok: false, error: 'That module JSON is invalid at ' + issueAt(mr.issues) + '.' };
		}
		const files: PackFile[] = [
			{
				path: chosenTrackId + '/modules/' + id + '/module.json',
				content: JSON.stringify(moduleCandidate, null, 2) + '\n'
			}
		];
		for (const lesson of lessonsRaw) {
			files.push({
				path: chosenTrackId + '/modules/' + id + '/lessons/' + String((lesson as Record<string, unknown>).id) + '.json',
				content: JSON.stringify(lesson, null, 2) + '\n'
			});
		}
		const trackFile = chosenTrack.trackFile;
		const currentTrackModules = Array.isArray(trackFile.modules) ? trackFile.modules : [];
		const updatedTrackModules = currentTrackModules.includes(id)
			? [...currentTrackModules]
			: [...currentTrackModules, id];
		const updatedTrack = { ...trackFile, modules: updatedTrackModules };
		files.push({
			path: chosenTrackId + '/track.json',
			content: JSON.stringify(updatedTrack, null, 2) + '\n'
		});
		return { ok: true, files };
	}
	const result = v.safeParse(moduleSchema, parsed);
	if (!result.success) {
		return { ok: false, error: 'That module JSON is invalid at ' + issueAt(result.issues) + '.' };
	}
	if (candidates.length === 0) {
		return {
			ok: false,
			error:
				'Module "' +
				id +
				'" is not in any track yet, and its lessons are ids only. Paste the module with full lesson objects to add it in one paste, or use a full pack.'
		};
	}
	const chosen =
		candidates.find((c) => c.trackId === effectiveSelectedTrackId) ??
		(candidates.length === 1 ? candidates[0] : undefined);
	if (!chosen) {
		return {
			ok: false,
			error:
				'Module "' +
				id +
				'" exists in ' +
				candidates.map((c) => c.trackId).join(', ') +
				'. Pick its track, then paste again.'
		};
	}
	if (
		isSpecificModule(selectedModule) &&
		(selectedModule.trackId !== chosen.trackId || selectedModule.moduleId !== chosen.moduleId)
	) {
		return {
			ok: false,
			error:
				'Module "' +
				id +
				'" already exists as "' +
				chosen.trackId +
				'/' +
				chosen.moduleId +
				'". Pick that module or Auto, then paste again.'
			};
	}
	if (selectedModule === 'new-module') {
		return {
			ok: false,
			error:
				'Module "' +
				id +
				'" already exists in track "' +
				chosen.trackId +
				'". Pick Auto or that module to update it; Add new module is for a new module id.'
		};
	}
	return {
		ok: true,
		files: [
			{
				path: chosen.trackId + '/modules/' + id + '/module.json',
				content: JSON.stringify(parsed, null, 2) + '\n'
			}
		]
	};
}
export interface ImportSummaryModule {
	id: string;
	title: string;
	lessonCount: number;
	isNew: boolean;
}

export interface ImportSummary {
	kind: 'new-track' | 'new-module' | 'update-module' | 'update-lessons';
	trackId: string;
	trackTitle: string;
	modules: ImportSummaryModule[];
	fileCount: number;
}

export type ResolveImportResult =
	| { ok: true; files: PackFile[]; summary: ImportSummary }
	| { ok: false; error: string };

const NOT_STEPWISE_MESSAGE =
	'That JSON is not a Stepwise lesson, module, or new track. Copy the prompt from Setup and ask the AI again.';

const ADD_ALLOWED_TOP = new Set(['kind', 'schema', 'track', 'modules']);
const ADD_ALLOWED_TRACK = new Set(['schema', 'id', 'title', 'languageVersion', 'profile', 'readme']);
const ADD_ALLOWED_MODULE = new Set(['schema', 'id', 'title', 'outcome', 'concepts', 'lessons']);
const ADD_ALLOWED_CONCEPT = new Set(['id', 'title', 'prerequisites', 'probeLessonId']);
const ADD_ALLOWED_LESSON = new Set([
	'schema',
	'id',
	'title',
	'concept',
	'probe',
	'exam',
	'prerequisites',
	'minutes',
	'steps',
	'sources'
]);

function unknownFieldError(obj: Record<string, unknown>, allowed: Set<string>, label: string): string | null {
	for (const key of Object.keys(obj)) {
		if (!allowed.has(key)) return label + ' has unknown field "' + key + '".';
	}
	return null;
}

function jsonFileContent(obj: unknown): string {
	return JSON.stringify(obj, null, 2) + '\n';
}

function normalizeAddConcept(raw: Record<string, unknown>): Record<string, unknown> {
	const concept: Record<string, unknown> = {
		id: raw.id,
		title: raw.title,
		prerequisites: Array.isArray(raw.prerequisites) ? [...raw.prerequisites] : raw.prerequisites
	};
	if (raw.probeLessonId !== undefined) concept.probeLessonId = raw.probeLessonId;
	return concept;
}

function catalogTrackModuleIds(track: PasteCatalogTrack): string[] {
	const fromFile = (track.trackFile as { modules?: unknown } | undefined)?.modules;
	if (Array.isArray(fromFile) && fromFile.length > 0) return [...(fromFile as string[])];
	if (Array.isArray(track.moduleIds) && track.moduleIds.length > 0) return [...track.moduleIds];
	return [];
}

interface ParsedAddModule {
	raw: Record<string, unknown>;
	id: string;
	lessons: Array<Record<string, unknown>>;
	concepts: Array<Record<string, unknown>> | undefined;
}

function parseAddModuleList(
	rawModules: unknown[]
): { ok: true; modules: ParsedAddModule[] } | { ok: false; error: string } {
	const seenModules = new Set<string>();
	const modules: ParsedAddModule[] = [];
	for (let mi = 0; mi < rawModules.length; mi++) {
		const raw = rawModules[mi];
		if (!isRecord(raw)) {
			return { ok: false, error: 'stepwise-add module at index ' + mi + ' must be an object.' };
		}
		const mid = raw.id;
		if (!isKebab(mid)) {
			return {
				ok: false,
				error:
					'stepwise-add module at index ' +
					mi +
					' has id ' +
					JSON.stringify(mid ?? null) +
					'; module ids must be kebab-case (lowercase letters, digits, and hyphens, starting with a letter or digit).'
			};
		}
		const unkModule = unknownFieldError(raw, ADD_ALLOWED_MODULE, 'stepwise-add module "' + mid + '"');
		if (unkModule) return { ok: false, error: unkModule };
		if (seenModules.has(mid)) {
			return { ok: false, error: 'stepwise-add contains duplicate module id "' + mid + '".' };
		}
		seenModules.add(mid);
		let concepts: Array<Record<string, unknown>> | undefined;
		if (raw.concepts !== undefined) {
			if (!Array.isArray(raw.concepts)) {
				return { ok: false, error: 'stepwise-add module "' + mid + '" concepts must be an array.' };
			}
			concepts = [];
			const seenConcepts = new Set<string>();
			for (let ci = 0; ci < raw.concepts.length; ci++) {
				const conceptRaw = raw.concepts[ci];
				if (!isRecord(conceptRaw)) {
					return {
						ok: false,
						error: 'stepwise-add module "' + mid + '" concept at index ' + ci + ' must be an object.'
					};
				}
				const unkConcept = unknownFieldError(
					conceptRaw,
					ADD_ALLOWED_CONCEPT,
					'stepwise-add module "' + mid + '" concept at index ' + ci
				);
				if (unkConcept) return { ok: false, error: unkConcept };
				if (typeof conceptRaw.id === 'string') {
					if (seenConcepts.has(conceptRaw.id)) {
						return {
							ok: false,
							error:
								'stepwise-add module "' + mid + '" contains duplicate concept id "' + conceptRaw.id + '".'
						};
					}
					seenConcepts.add(conceptRaw.id);
				}
				concepts.push(normalizeAddConcept(conceptRaw));
			}
		}
		if (!Array.isArray(raw.lessons)) {
			return {
				ok: false,
				error: 'stepwise-add module "' + mid + '" lessons must be an array of full lesson objects.'
			};
		}
		if (raw.lessons.length === 0) {
			return { ok: false, error: 'A module needs at least one lesson.' };
		}
		const seenLessons = new Set<string>();
		const lessons: Array<Record<string, unknown>> = [];
		for (let li = 0; li < raw.lessons.length; li++) {
			const lesson = raw.lessons[li];
			const label =
				isRecord(lesson) && typeof lesson.id === 'string'
					? 'stepwise-add module "' + mid + '" lesson at index ' + li + ' ("' + lesson.id + '")'
					: 'stepwise-add module "' + mid + '" lesson at index ' + li;
			if (!isRecord(lesson)) {
				return { ok: false, error: label + ' must be a full lesson object.' };
			}
			const unkLesson = unknownFieldError(lesson, ADD_ALLOWED_LESSON, label);
			if (unkLesson) return { ok: false, error: unkLesson };
			const lid = lesson.id as unknown;
			if (!isKebab(lid)) {
				return { ok: false, error: label + ' has id ' + JSON.stringify(lid ?? null) + '; lesson ids must be kebab-case.' };
			}
			if (seenLessons.has(lid)) {
				return {
					ok: false,
					error: 'stepwise-add module "' + mid + '" contains duplicate lesson id "' + lid + '".'
				};
			}
			seenLessons.add(lid);
			const lr = v.safeParse(lessonSchema, lesson);
			if (!lr.success) {
				return { ok: false, error: label + ' invalid at ' + issueAt(lr.issues) + '.' };
			}
			lessons.push(lesson);
		}
		modules.push({ raw, id: mid, lessons, concepts });
	}
	return { ok: true, modules };
}

function resolveStepwiseAdd(root: Record<string, unknown>, catalog: PasteCatalog): ResolveImportResult {
	const fail = (error: string): ResolveImportResult => ({ ok: false, error });
	if (root.kind !== 'stepwise-add') {
		return fail('stepwise-add kind must be "stepwise-add" (got ' + JSON.stringify(root.kind ?? null) + ').');
	}
	if (root.schema !== 1) {
		return fail('stepwise-add schema must be 1 (got ' + JSON.stringify(root.schema ?? null) + ').');
	}
	const unkTop = unknownFieldError(root, ADD_ALLOWED_TOP, 'stepwise-add object');
	if (unkTop) return fail(unkTop);
	if (!Array.isArray(root.modules) || root.modules.length === 0) {
		return fail('stepwise-add modules must be a non-empty array; include at least one module.');
	}
	const isNewTrack = isRecord(root.track);
	if (typeof root.track !== 'string' && !isNewTrack) {
		return fail('stepwise-add track must be an existing track id string or a new-track object.');
	}
	const parsed = parseAddModuleList(root.modules);
	if (!parsed.ok) return fail(parsed.error);

	if (isNewTrack) {
		const trackObj = root.track as Record<string, unknown>;
		const unkTrack = unknownFieldError(trackObj, ADD_ALLOWED_TRACK, 'New track object');
		if (unkTrack) return fail(unkTrack);
		const trackIdRaw = trackObj.id;
		if (!isKebab(trackIdRaw)) {
			return fail(
				'New track id "' +
					String(trackIdRaw) +
					'" must be kebab-case (lowercase letters, digits, and hyphens, starting with a letter or digit).'
			);
		}
		const trackId = trackIdRaw;
		if ((catalog.tracks ?? []).some((t) => t.trackId === trackId)) {
			return fail(
				'Track "' +
					trackId +
					'" already exists. Use "track": "' +
					trackId +
					'" (the track id string) to add modules to it instead of a new-track object.'
			);
		}
		let readme: string | undefined;
		if (trackObj.readme !== undefined) {
			if (typeof trackObj.readme !== 'string') return fail('New track readme must be a string.');
			if (trackObj.readme.length > MAX_README_CHARS) {
				return fail(
					'New track readme is over 200 KB (' + trackObj.readme.length + ' characters); shorten it or drop it.'
				);
			}
			readme = trackObj.readme;
		}
		const moduleIds = parsed.modules.map((m) => m.id);
		const trackFile: Record<string, unknown> = {
			schema: trackObj.schema ?? 1,
			id: trackId,
			title: trackObj.title,
			languageVersion: trackObj.languageVersion,
			profile: trackObj.profile,
			modules: moduleIds
		};
		const tr = v.safeParse(trackSchema, trackFile);
		if (!tr.success) return fail('New track invalid at ' + issueAt(tr.issues) + '.');
		const files: PackFile[] = [{ path: trackId + '/track.json', content: jsonFileContent(trackFile) }];
		if (readme !== undefined) files.push({ path: trackId + '/README.md', content: readme });
		const summaries: ImportSummaryModule[] = [];
		for (const mod of parsed.modules) {
			const conceptIds = (mod.concepts ?? [])
				.map((c) => c.id)
				.filter((x): x is string => typeof x === 'string');
			for (const lesson of mod.lessons) {
				if (!conceptIds.includes(lesson.concept as string)) {
					return fail(
						'Lesson "' +
							String(lesson.id) +
							'" in module "' +
							mod.id +
							'" has concept "' +
							String(lesson.concept) +
							'" which is not in this module\'s concepts.'
					);
				}
			}
			const candidate: Record<string, unknown> = {
				schema: mod.raw.schema ?? 1,
				id: mod.id,
				title: mod.raw.title,
				outcome: mod.raw.outcome,
				concepts: mod.concepts,
				lessons: mod.lessons.map((l) => l.id as string)
			};
			const mr = v.safeParse(moduleSchema, candidate);
			if (!mr.success) {
				return fail('stepwise-add module "' + mod.id + '" invalid at ' + issueAt(mr.issues) + '.');
			}
			files.push({
				path: trackId + '/modules/' + mod.id + '/module.json',
				content: jsonFileContent(candidate)
			});
			for (const lesson of mod.lessons) {
				files.push({
					path: trackId + '/modules/' + mod.id + '/lessons/' + String(lesson.id) + '.json',
					content: jsonFileContent(lesson)
				});
			}
			summaries.push({
				id: mod.id,
				title: candidate.title as string,
				lessonCount: mod.lessons.length,
				isNew: true
			});
		}
		const capError = assertCaps(files, 'Import');
		if (capError) return fail(capError);
		return {
			ok: true,
			files,
			summary: {
				kind: 'new-track',
				trackId,
				trackTitle: trackFile.title as string,
				modules: summaries,
				fileCount: files.length
			}
		};
	}

	const trackId = root.track as string;
	const catalogTrack = (catalog.tracks ?? []).find((t) => t.trackId === trackId);
	if (!catalogTrack) {
		const known = (catalog.tracks ?? []).map((t) => t.trackId);
		return fail(
			'Track "' +
				trackId +
				'" is not a known track. Known tracks: ' +
				(known.length > 0 ? known.join(', ') : 'none') +
				'. Use one of those ids as "track", or paste a new-track object to create a new track.'
		);
	}
	const trackTitle =
		typeof catalogTrack.trackFile?.title === 'string' ? catalogTrack.trackFile.title : trackId;
	const trackModuleIdsBefore = catalogTrackModuleIds(catalogTrack);
	const existingById = new Map<string, PasteCatalogModule>();
	for (const entry of catalog.modules ?? []) {
		if (entry.trackId === trackId) existingById.set(entry.moduleId, entry);
	}
	const files: PackFile[] = [];
	const summaries: ImportSummaryModule[] = [];
	let addedNewModule = false;
	for (const mod of parsed.modules) {
		const existing = existingById.get(mod.id);
		const existingFile = existing?.module as PasteCatalogModuleFile | undefined;
		if (!existingFile) {
			addedNewModule = true;
			const conceptIds = (mod.concepts ?? [])
				.map((c) => c.id)
				.filter((x): x is string => typeof x === 'string');
			for (const lesson of mod.lessons) {
				if (!conceptIds.includes(lesson.concept as string)) {
					return fail(
						'Lesson "' +
							String(lesson.id) +
							'" in module "' +
							mod.id +
							'" has concept "' +
							String(lesson.concept) +
							'" which is not in this module\'s concepts.'
					);
				}
				const elsewhere = (catalog.lessons ?? []).find(
					(l) => l.trackId === trackId && l.lessonId === (lesson.id as string)
				);
				if (elsewhere) {
					return fail(
						'Lesson "' +
							String(lesson.id) +
							'" already exists in module "' +
							elsewhere.moduleId +
							'" of track "' +
							trackId +
							'". Paste it alone to update it there, or give this lesson a new id.'
					);
				}
			}
			const candidate: Record<string, unknown> = {
				schema: mod.raw.schema ?? 1,
				id: mod.id,
				title: mod.raw.title,
				outcome: mod.raw.outcome,
				concepts: mod.concepts,
				lessons: mod.lessons.map((l) => l.id as string)
			};
			const mr = v.safeParse(moduleSchema, candidate);
			if (!mr.success) {
				return fail('stepwise-add module "' + mod.id + '" invalid at ' + issueAt(mr.issues) + '.');
			}
			files.push({
				path: trackId + '/modules/' + mod.id + '/module.json',
				content: jsonFileContent(candidate)
			});
			for (const lesson of mod.lessons) {
				files.push({
					path: trackId + '/modules/' + mod.id + '/lessons/' + String(lesson.id) + '.json',
					content: jsonFileContent(lesson)
				});
			}
			summaries.push({
				id: mod.id,
				title: candidate.title as string,
				lessonCount: mod.lessons.length,
				isNew: true
			});
			continue;
		}
		const mergedConcepts: Array<Record<string, unknown>> = [];
		const seenMergedConcepts = new Set<string>();
		for (const existingConcept of existingFile.concepts ?? []) {
			const normalized = normalizeAddConcept(existingConcept as unknown as Record<string, unknown>);
			if (typeof normalized.id === 'string') {
				if (seenMergedConcepts.has(normalized.id)) {
					return fail(
						'stepwise-add module "' +
							mod.id +
							'" already has duplicate concept id "' +
							normalized.id +
							'" in its existing concepts; fix the module concepts first.'
					);
				}
				seenMergedConcepts.add(normalized.id);
			}
			mergedConcepts.push(normalized);
		}
		if (mod.concepts) {
			const seenProvidedConcepts = new Set<string>();
			for (const provided of mod.concepts) {
				if (typeof provided.id === 'string') {
					if (seenProvidedConcepts.has(provided.id)) {
						return fail(
							'stepwise-add module "' +
								mod.id +
								'" contains duplicate concept id "' +
								provided.id +
								'".'
						);
					}
					seenProvidedConcepts.add(provided.id);
				}
				const idx = mergedConcepts.findIndex((c) => c.id === provided.id);
				if (idx >= 0) mergedConcepts[idx] = provided;
				else mergedConcepts.push(provided);
			}
		}
		const mergedConceptIds = new Set(
			mergedConcepts.map((c) => c.id).filter((x): x is string => typeof x === 'string')
		);
		for (const lesson of mod.lessons) {
			if (!mergedConceptIds.has(lesson.concept as string)) {
				return fail(
					'Lesson "' +
						String(lesson.id) +
						'" in module "' +
						mod.id +
						'" has concept "' +
						String(lesson.concept) +
						'" which is not in the merged module concepts. Add that concept to the module concepts in the paste, or fix the lesson concept.'
				);
			}
			const elsewhere = (catalog.lessons ?? []).find(
				(l) =>
					l.trackId === trackId &&
					l.lessonId === (lesson.id as string) &&
					l.moduleId !== mod.id
			);
			if (elsewhere) {
				return fail(
					'Lesson "' +
						String(lesson.id) +
						'" already exists in module "' +
						elsewhere.moduleId +
						'" of track "' +
						trackId +
						'". A lesson cannot move modules by reimport; fix it in module "' +
						elsewhere.moduleId +
						'" or remove it from this paste.'
				);
			}
		}
		const pastedConceptById = new Map<string, string>();
		for (const lesson of mod.lessons) pastedConceptById.set(lesson.id as string, lesson.concept as string);
		const catalogConceptById = new Map<string, string>();
		for (const entry of catalog.lessons ?? []) {
			if (entry.trackId === trackId && entry.moduleId === mod.id) {
				catalogConceptById.set(entry.lessonId, entry.conceptId);
			}
		}
		const conceptOf = (lessonId: string): string | undefined =>
			pastedConceptById.get(lessonId) ?? catalogConceptById.get(lessonId);
		const mergedLessonIds = [...lessonIdsOf(existing as PasteCatalogModule)];
		for (const lesson of mod.lessons) {
			const lid = lesson.id as string;
			if (mergedLessonIds.includes(lid)) continue;
			let insertAt = mergedLessonIds.length;
			for (let i = mergedLessonIds.length - 1; i >= 0; i--) {
				if (conceptOf(mergedLessonIds[i]) === (lesson.concept as string)) {
					insertAt = i + 1;
					break;
				}
			}
			mergedLessonIds.splice(insertAt, 0, lid);
		}
		const candidate: Record<string, unknown> = {
			schema: mod.raw.schema ?? existingFile.schema ?? 1,
			id: mod.id,
			title: mod.raw.title !== undefined ? mod.raw.title : existingFile.title,
			outcome: mod.raw.outcome !== undefined ? mod.raw.outcome : existingFile.outcome,
			concepts: mergedConcepts,
			lessons: mergedLessonIds
		};
		const mr = v.safeParse(moduleSchema, candidate);
		if (!mr.success) {
			return fail('stepwise-add module "' + mod.id + '" invalid at ' + issueAt(mr.issues) + '.');
		}
		for (const lesson of mod.lessons) {
			files.push({
				path: trackId + '/modules/' + mod.id + '/lessons/' + String(lesson.id) + '.json',
				content: jsonFileContent(lesson)
			});
		}
		files.push({
			path: trackId + '/modules/' + mod.id + '/module.json',
			content: jsonFileContent(candidate)
		});
		summaries.push({
			id: mod.id,
			title: candidate.title as string,
			lessonCount: mod.lessons.length,
			isNew: false
		});
	}
	if (addedNewModule) {
		const updatedModuleIds = [...trackModuleIdsBefore];
		for (const summary of summaries) {
			if (summary.isNew && !updatedModuleIds.includes(summary.id)) updatedModuleIds.push(summary.id);
		}
		const updatedTrack = {
			...((catalogTrack.trackFile ?? { id: trackId }) as Record<string, unknown>),
			modules: updatedModuleIds
		};
		files.push({ path: trackId + '/track.json', content: jsonFileContent(updatedTrack) });
	}
	const capError = assertCaps(files, 'Import');
	if (capError) return fail(capError);
	return {
		ok: true,
		files,
		summary: {
			kind: addedNewModule ? 'new-module' : 'update-module',
			trackId,
			trackTitle,
			modules: summaries,
			fileCount: files.length
		}
	};
}

export function extractJsonObject(
	text: string
): { ok: true; value: unknown } | { ok: false; error: string } {
	const parseCandidate = (s: string): { parsed: true; value: unknown } | { parsed: false } => {
		try {
			return { parsed: true, value: JSON.parse(s) };
		} catch {
			return { parsed: false };
		}
	};
	let sawNonObject = false;
	const fenceRe = /```[^\S\r\n]*[A-Za-z0-9_-]*[^\S\r\n]*\r?\n?([\s\S]*?)```/g;
	let match: RegExpExecArray | null;
	while ((match = fenceRe.exec(text)) !== null) {
		const r = parseCandidate(match[1].trim());
		if (r.parsed) {
			if (isRecord(r.value)) return { ok: true, value: r.value };
			sawNonObject = true;
		}
	}
	const raw = parseCandidate(text.trim());
	if (raw.parsed) {
		if (isRecord(raw.value)) return { ok: true, value: raw.value };
		sawNonObject = true;
	}
	const first = text.indexOf('{');
	const last = text.lastIndexOf('}');
	if (first >= 0 && last > first) {
		const r = parseCandidate(text.slice(first, last + 1));
		if (r.parsed) {
			if (isRecord(r.value)) return { ok: true, value: r.value };
			sawNonObject = true;
		}
	}
	// Balanced-brace scan: a JSON string value can itself contain fences
	// (a new-track readme with install commands usually does), which
	// truncates the lazy fence match above. Try each '{' as a candidate
	// start, find its matching '}' respecting strings, and parse that span.
	for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
		let depth = 0;
		let inString = false;
		let escaped = false;
		let end = -1;
		for (let i = start; i < text.length; i++) {
			const ch = text[i];
			if (inString) {
				if (escaped) escaped = false;
				else if (ch === '\\') escaped = true;
				else if (ch === '"') inString = false;
			} else if (ch === '"') inString = true;
			else if (ch === '{') depth++;
			else if (ch === '}') {
				depth--;
				if (depth === 0) {
					end = i;
					break;
				}
			}
		}
		if (end < 0) break;
		const r = parseCandidate(text.slice(start, end + 1));
		if (r.parsed && isRecord(r.value)) return { ok: true, value: r.value };
		if (r.parsed) sawNonObject = true;
	}
	if (sawNonObject) {
		return {
			ok: false,
			error: 'That JSON is not an object; paste a Stepwise lesson, module, or new track object.'
		};
	}
	return { ok: false, error: 'No JSON object found in the paste.' };
}

function summaryTrackAndModuleFromFiles(
	files: PackFile[]
): { trackId: string; moduleId: string } {
	for (const f of files) {
		if (f.path.endsWith('/module.json')) {
			const parts = f.path.split('/');
			return { trackId: parts[0] ?? '', moduleId: parts[2] ?? '' };
		}
	}
	for (const f of files) {
		const parts = f.path.split('/');
		if (parts.length >= 4 && parts[1] === 'modules') {
			return { trackId: parts[0] ?? '', moduleId: parts[2] ?? '' };
		}
	}
	return { trackId: '', moduleId: '' };
}

export function resolveImport(
	text: string,
	catalog: PasteCatalog,
	selected?: { selectedTrackId?: string | null; selectedModule?: PasteSelectedModule }
): ResolveImportResult {
	const extracted = extractJsonObject(text);
	if (!extracted.ok) return { ok: false, error: NOT_STEPWISE_MESSAGE };
	const value = extracted.value as Record<string, unknown>;

	if (value.kind === 'stepwise-add') {
		return resolveStepwiseAdd(value, catalog);
	}

	if (value.kind === 'stepwise-pack') {
		const packResult = parsePack(JSON.stringify(value));
		if (!packResult.ok) return packResult;
		const trackObj = isRecord(value.track) ? value.track : {};
		const trackId = typeof trackObj.id === 'string' ? trackObj.id : '';
		const catalogTrack = (catalog.tracks ?? []).find((t) => t.trackId === trackId);
		const trackTitle =
			typeof catalogTrack?.trackFile?.title === 'string'
				? catalogTrack.trackFile.title
				: typeof trackObj.title === 'string'
					? trackObj.title
					: trackId;
		const existingModuleIds = catalogTrack
			? new Set(catalogTrackModuleIds(catalogTrack))
			: null;
		const modules: ImportSummaryModule[] = [];
		if (Array.isArray(value.modules)) {
			for (const raw of value.modules) {
				if (!isRecord(raw) || typeof raw.id !== 'string') continue;
				const prefix = trackId + '/modules/' + raw.id + '/lessons/';
				const lessonCount = packResult.files.filter((f) => f.path.startsWith(prefix)).length;
				modules.push({
					id: raw.id,
					title: typeof raw.title === 'string' ? raw.title : raw.id,
					lessonCount,
					isNew: existingModuleIds ? !existingModuleIds.has(raw.id) : true
				});
			}
		}
		if (modules.length === 0) {
			const seen = new Set<string>();
			for (const f of packResult.files) {
				const parts = f.path.split('/');
				if (parts.length >= 3 && parts[1] === 'modules' && !seen.has(parts[2])) {
					seen.add(parts[2]);
					const prefix = trackId + '/modules/' + parts[2] + '/lessons/';
					modules.push({
						id: parts[2],
						title: parts[2],
						lessonCount: packResult.files.filter((x) => x.path.startsWith(prefix)).length,
						isNew: existingModuleIds ? !existingModuleIds.has(parts[2]) : true
					});
				}
			}
		}
		const kind: ImportSummary['kind'] = !catalogTrack
			? 'new-track'
			: modules.some((m) => m.isNew)
				? 'new-module'
				: 'update-module';
		return {
			ok: true,
			files: packResult.files,
			summary: { kind, trackId, trackTitle, modules, fileCount: packResult.files.length }
		};
	}

	if (Array.isArray(value.steps)) {
		const r = parseSingleLessonPaste(
			JSON.stringify(value),
			catalog,
			selected?.selectedTrackId,
			selected?.selectedModule
		);
		if (!r.ok) return r;
		const { trackId, moduleId } = summaryTrackAndModuleFromFiles(r.files);
		const catMod = (catalog.modules ?? []).find(
			(m) => m.trackId === trackId && m.moduleId === moduleId
		);
		const catTrack = (catalog.tracks ?? []).find((t) => t.trackId === trackId);
		return {
			ok: true,
			files: r.files,
			summary: {
				kind: 'update-lessons',
				trackId,
				trackTitle: typeof catTrack?.trackFile?.title === 'string' ? catTrack.trackFile.title : trackId,
				modules: [
					{
						id: moduleId,
						title:
							typeof catMod?.module?.title === 'string' ? catMod.module.title : moduleId,
						lessonCount: 1,
						isNew: false
					}
				],
				fileCount: r.files.length
			}
		};
	}

	if (Array.isArray(value.concepts) && Array.isArray(value.lessons)) {
		const hint = typeof value.track === 'string' ? value.track : undefined;
		const stripped: Record<string, unknown> = { ...value };
		delete stripped.track;
		// An explicit caller selection wins over the in-paste track hint.
		const r = parseSingleModulePaste(
			JSON.stringify(stripped),
			catalog,
			selected?.selectedTrackId ?? hint,
			selected?.selectedModule
		);
		if (!r.ok) return r;
		const { trackId, moduleId } = summaryTrackAndModuleFromFiles(r.files);
		const catMod = (catalog.modules ?? []).find(
			(m) => m.trackId === trackId && m.moduleId === moduleId
		);
		const catTrack = (catalog.tracks ?? []).find((t) => t.trackId === trackId);
		const wroteTrack = r.files.some((f) => f.path === trackId + '/track.json');
		const isNew = wroteTrack
			? true
			: catTrack
				? !catalogTrackModuleIds(catTrack).includes(moduleId)
				: false;
		return {
			ok: true,
			files: r.files,
			summary: {
				kind: isNew ? 'new-module' : 'update-module',
				trackId,
				trackTitle: typeof catTrack?.trackFile?.title === 'string' ? catTrack.trackFile.title : trackId,
				modules: [
					{
						id: moduleId,
						title: typeof value.title === 'string' ? value.title : (catMod?.module?.title ?? moduleId),
						lessonCount: value.lessons.length,
						isNew
					}
				],
				fileCount: r.files.length
			}
		};
	}

	return { ok: false, error: NOT_STEPWISE_MESSAGE };
}

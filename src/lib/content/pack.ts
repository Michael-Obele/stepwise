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
function assertCaps(files: PackFile[]): string | null {
	if (files.length > MAX_FILES) {
		return 'Pack expands to ' + files.length + ' files, over the 1000-file limit; split the pack (one module per pack file).';
	}
	for (const f of files) {
		if (f.content.length > MAX_FILE_CHARS) {
			return 'Pack file "' + f.path + '" is over 1 MB (' + f.content.length + ' characters); split or shrink that file.';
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
					'. Pick its track above, then paste again.'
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
			'). Pick the module above, or add this lesson with a full pack naming the exact module.'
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
	if (typeof parsed.id !== 'string') {
		return { ok: false, error: moduleSchemaError(parsed) };
	}
	const id = parsed.id;
	const candidates = (catalog.modules ?? []).filter((c) => c.moduleId === id);
	const lessonsRaw = parsed.lessons;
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
					'" above, but this paste creates new module "' +
					id +
					'". Pick Add new module or Auto, then paste again.'
			};
		}
		const tracks = catalog.tracks ?? [];
		let chosenTrack: PasteCatalogTrack | undefined;
		if (selectedTrackId) chosenTrack = tracks.find((t) => t.trackId === selectedTrackId);
		else if (tracks.length === 1) chosenTrack = tracks[0];
		if (!chosenTrack) {
			return {
				ok: false,
				error: 'Pick the track for new module "' + id + '" above, then paste again.'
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
		const conceptIds: string[] = Array.isArray(parsed.concepts)
			? parsed.concepts.filter(isRecord).map((c) => c.id).filter((x): x is string => typeof x === 'string')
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
		const moduleCandidate: Record<string, unknown> = { ...parsed, lessons: lessonIds };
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
		candidates.find((c) => c.trackId === selectedTrackId) ??
		(candidates.length === 1 ? candidates[0] : undefined);
	if (!chosen) {
		return {
			ok: false,
			error:
				'Module "' +
				id +
				'" exists in ' +
				candidates.map((c) => c.trackId).join(', ') +
				'. Pick its track above, then paste again.'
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
				'". Pick that module or Auto above, then paste again.'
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
				'". Pick it above or Auto to update it; Add new module is for a new module id.'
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

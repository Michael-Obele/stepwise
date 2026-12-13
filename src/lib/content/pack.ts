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

export type ResolveSingleResult = { ok: true; file: PackFile } | { ok: false; error: string };

// Resolve one pasted lesson JSON to the existing lesson file it updates.
// The lesson id must already exist in the catalog: new lessons need a full
// pack with the updated module file. Pure: no filesystem, no app imports.
export function parseSingleLessonPaste(
	text: string,
	catalogLessons: ReadonlyArray<{ trackId: string; moduleId: string; lessonId: string }>,
	selectedTrackId?: string | null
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
	const candidates = catalogLessons.filter((c) => c.lessonId === id);
	const chosen =
		candidates.find((c) => c.trackId === selectedTrackId) ??
		(candidates.length === 1 ? candidates[0] : undefined);
	if (!chosen) {
		if (candidates.length === 0) {
			return {
				ok: false,
				error:
					'Lesson "' +
					id +
					'" is not in any track yet. New lessons need a full pack with the updated module file (see guide step 4).'
			};
		}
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
	return {
		ok: true,
		file: {
			path: chosen.trackId + '/modules/' + chosen.moduleId + '/lessons/' + id + '.json',
			content: JSON.stringify(parsed, null, 2) + '\n'
		}
	};
}

// Resolve one pasted module.json to the existing module file it updates.
// The module id must already exist in a track: new modules need a full pack.
// Like the loose-file picker path, this does not check that the lesson files
// listed in the module exist. Pure: no filesystem, no app imports.
export function parseSingleModulePaste(
	text: string,
	tracksWithModule: ReadonlyArray<{ trackId: string; moduleId: string }>,
	selectedTrackId?: string | null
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
	const result = v.safeParse(moduleSchema, parsed);
	if (!result.success) {
		return { ok: false, error: 'That module JSON is invalid at ' + issueAt(result.issues) + '.' };
	}
	const id = (parsed as { id: string }).id;
	const candidates = tracksWithModule.filter((c) => c.moduleId === id);
	const chosen =
		candidates.find((c) => c.trackId === selectedTrackId) ??
		(candidates.length === 1 ? candidates[0] : undefined);
	if (!chosen) {
		if (candidates.length === 0) {
			return {
				ok: false,
				error: 'Module "' + id + '" is not in any track yet. New modules need a full pack.'
			};
		}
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
	return {
		ok: true,
		file: {
			path: chosen.trackId + '/modules/' + id + '/module.json',
			content: JSON.stringify(parsed, null, 2) + '\n'
		}
	};
}

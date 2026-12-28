import {
  companionBaseUrl,
  companionFetch,
  getCompanionToken,
} from "./clientRun";
import { companionStatus } from "./companionStatus.svelte";
import { resolveCompanionSyncBaseUrl } from "./progressSync";
import {
  deleteSettingValue,
  getSettingValue,
  putSettingValue,
} from "#lib/progress/store";
import type { Lesson, Module, Track } from "#lib/content/types";

const SYNC_TIMEOUT_MS = 20_000;
const MANIFEST_KEY = "contentSync:manifest";
const NEW_TRACKS_KEY = "contentSync:newTracks";
const NEW_LESSONS_KEY = "contentSync:newLessons";
const LESSON_PATH_PATTERN =
  /^([a-z0-9][a-z0-9-]*)\/modules\/[a-z0-9-]+\/lessons\/([a-z0-9-]+)\.json$/;
const CONTENT_PATH_PATTERN =
  /^[a-z0-9][a-z0-9-]*\/(track\.json|README\.md|modules\/[a-z0-9-]+\/(module\.json|lessons\/[a-z0-9-]+\.json))$/;

export interface CompanionFileEntry {
  path: string;
  size: number;
  mtimeMs: number;
  // True for files saved locally by import. A companion sync never evicts
  // or overwrites these unless the companion serves the same path.
  local?: boolean;
}

export interface CompanionLessonMeta {
  trackId: string;
  moduleId: string;
  lessonId: string;
  title: string;
  minutes: number;
  conceptId: string;
  prerequisites: string[];
  probe?: boolean;
}

export interface CompanionConceptMeta {
  trackId: string;
  moduleId: string;
  conceptId: string;
  title: string;
  prerequisites: string[];
  probeLessonId?: string;
}

export interface CompanionCatalogTrack {
  track: Track;
  modules: Module[];
  lessons: CompanionLessonMeta[];
  concepts: CompanionConceptMeta[];
}

export type CompanionCatalog = CompanionCatalogTrack[];

export interface MergeableTrack {
  track: Track;
  modules: Module[];
  lessons: CompanionLessonMeta[];
  concepts: CompanionConceptMeta[];
  error: string | null;
}

export interface MergedLessonMeta extends CompanionLessonMeta {
  fromCompanion: boolean;
}

export interface MergedTrack extends Omit<MergeableTrack, "lessons"> {
  lessons: MergedLessonMeta[];
  fromCompanion: boolean;
}

// Server content wins on id collisions. Companion-only tracks are appended
// after server tracks in companion catalog order.
export function mergeCompanionCatalog(
  serverTracks: MergeableTrack[],
  companionTracks: CompanionCatalogTrack[],
): MergedTrack[] {
  const merged: MergedTrack[] = serverTracks.map((item) => ({
    ...item,
    modules: [...item.modules],
    concepts: [...item.concepts],
    lessons: item.lessons.map((lesson) => ({
      ...lesson,
      fromCompanion: false,
    })),
    fromCompanion: false,
  }));
  const byTrack = new Map(merged.map((item) => [item.track.id, item]));
  for (const entry of companionTracks) {
    const existing = byTrack.get(entry.track.id);
    if (!existing) {
      const added: MergedTrack = {
        track: entry.track,
        modules: [...entry.modules],
        concepts: [...entry.concepts],
        lessons: entry.lessons.map((lesson) => ({
          ...lesson,
          fromCompanion: true,
        })),
        error: null,
        fromCompanion: true,
      };
      merged.push(added);
      byTrack.set(entry.track.id, added);
      continue;
    }
    const moduleIds = new Set(existing.modules.map((m) => m.id));
    for (const mod of entry.modules) {
      if (!moduleIds.has(mod.id)) {
        moduleIds.add(mod.id);
        existing.modules.push(mod);
      }
    }
    const conceptIds = new Set(existing.concepts.map((c) => c.conceptId));
    for (const concept of entry.concepts) {
      if (!conceptIds.has(concept.conceptId)) {
        conceptIds.add(concept.conceptId);
        existing.concepts.push(concept);
      }
    }
    const lessonIds = new Set(existing.lessons.map((l) => l.lessonId));
    for (const lesson of entry.lessons) {
      if (!lessonIds.has(lesson.lessonId)) {
        lessonIds.add(lesson.lessonId);
        existing.lessons.push({ ...lesson, fromCompanion: true });
      }
    }
  }
  return merged;
}

export type ContentSyncResult =
  | {
      kind: "ok";
      ok: true;
      fetched: number;
      removed: number;
      total: number;
      skipped: number;
    }
  | { kind: "no-token"; ok: false; message: string }
  | { kind: "unauthorized"; ok: false; message: string }
  | { kind: "origin-not-allowed"; ok: false; message: string }
  | { kind: "invalid"; ok: false; message: string }
  | { kind: "timeout"; ok: false; message: string }
  | { kind: "unreachable"; ok: false; message: string }
  | { kind: "server-error"; ok: false; message: string }
  | { kind: "local-error"; ok: false; message: string };

function fileKey(path: string): string {
  return "contentSync:file:" + path;
}

function byPath(a: { path: string }, b: { path: string }): number {
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

function parseEntries(value: unknown): CompanionFileEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: CompanionFileEntry[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    if (
      typeof entry.path !== "string" ||
      !CONTENT_PATH_PATTERN.test(entry.path) ||
      typeof entry.size !== "number" ||
      !Number.isFinite(entry.size) ||
      typeof entry.mtimeMs !== "number" ||
      !Number.isFinite(entry.mtimeMs)
    ) {
      continue;
    }
    entries.push({
      path: entry.path,
      size: entry.size,
      mtimeMs: entry.mtimeMs,
      ...(entry.local === true ? { local: true } : {}),
    });
  }
  return entries.sort(byPath);
}

async function loadCachedContent(): Promise<{
  existed: boolean;
  files: CompanionFileEntry[];
  texts: Map<string, string>;
}> {
  const stored = await getSettingValue<unknown>(MANIFEST_KEY);
  const existed = stored !== undefined;
  const files =
    stored && typeof stored === "object"
      ? parseEntries((stored as { files?: unknown }).files)
      : [];
  const texts = new Map<string, string>();
  for (const entry of files) {
    const text = await getSettingValue<string>(fileKey(entry.path));
    if (typeof text === "string") texts.set(entry.path, text);
  }
  return { existed, files, texts };
}

function trackIdFromPath(path: string): string | null {
  const slash = path.indexOf("/");
  return slash > 0 ? path.slice(0, slash) : null;
}

export function contentIdsFromPaths(paths: string[]): {
  tracks: string[];
  lessons: string[];
} {
  const tracks = new Set<string>();
  const lessons = new Set<string>();
  for (const path of paths) {
    const trackId = trackIdFromPath(path);
    if (trackId) tracks.add(trackId);
    const match = LESSON_PATH_PATTERN.exec(path);
    if (match) lessons.add(match[1] + "/" + match[2]);
  }
  return { tracks: [...tracks].sort(), lessons: [...lessons].sort() };
}

export function newContentIds(
  oldPaths: string[],
  newPaths: string[],
): { tracks: string[]; lessons: string[] } {
  const old = contentIdsFromPaths(oldPaths);
  const next = contentIdsFromPaths(newPaths);
  const oldTracks = new Set(old.tracks);
  const oldLessons = new Set(old.lessons);
  return {
    tracks: next.tracks.filter((id) => !oldTracks.has(id)),
    lessons: next.lessons.filter((id) => !oldLessons.has(id)),
  };
}

async function readStringSet(key: string): Promise<Set<string>> {
  const value = await getSettingValue<unknown>(key);
  return new Set(
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [],
  );
}

export async function getNewMarkers(): Promise<{
  tracks: Set<string>;
  lessons: Set<string>;
}> {
  return {
    tracks: await readStringSet(NEW_TRACKS_KEY),
    lessons: await readStringSet(NEW_LESSONS_KEY),
  };
}

export function clearSeenMarkers(
  markers: { tracks: Set<string>; lessons: Set<string> },
  trackId: string,
  lessonId: string,
): { tracks: Set<string>; lessons: Set<string> } {
  const lessons = new Set(markers.lessons);
  lessons.delete(trackId + "/" + lessonId);
  const tracks = new Set(markers.tracks);
  const prefix = trackId + "/";
  let hasNewLesson = false;
  for (const key of lessons) {
    if (key.startsWith(prefix)) {
      hasNewLesson = true;
      break;
    }
  }
  if (!hasNewLesson) tracks.delete(trackId);
  return { tracks, lessons };
}

let syncChain: Promise<unknown> = Promise.resolve();

// Single queue for sync and marker writes so a sync cannot overwrite a
// concurrent markLessonSeen with its earlier marker snapshot.
function enqueue<T>(task: () => Promise<T> | T): Promise<T> {
  const run = syncChain.then(task, task);
  syncChain = run.catch(() => {});
  return run;
}

export function markLessonSeen(
  trackId: string,
  lessonId: string,
): Promise<void> {
  return enqueue(async () => {
    const updated = clearSeenMarkers(await getNewMarkers(), trackId, lessonId);
    await putSettingValue(NEW_TRACKS_KEY, [...updated.tracks].sort());
    await putSettingValue(NEW_LESSONS_KEY, [...updated.lessons].sort());
  });
}

export interface SaveLocalContentResult {
  saved: string[];
  rejected: Array<{ path: string; reason: string }>;
}

// Save imported content files in this browser's storage (the same settings
// store a companion sync fills). Texts are written first and the manifest
// last, so a failed save never leaves a half-visible catalog. Entries are
// marked local so a later companion sync keeps them.
export function saveLocalContent(
  files: Record<string, string>,
  seedTracks: Track[] = [],
): Promise<SaveLocalContentResult> {
  return enqueue(async () => {
    const { files: oldFiles, texts: oldTexts } = await loadCachedContent();
    const saved: string[] = [];
    const rejected: SaveLocalContentResult["rejected"] = [];
    for (const [path, text] of Object.entries(files)) {
      if (!CONTENT_PATH_PATTERN.test(path)) {
        rejected.push({ path, reason: "Not a Stepwise content file path." });
        continue;
      }
      await putSettingValue(fileKey(path), text);
      saved.push(path);
    }
    if (saved.length === 0) return { saved, rejected };
    // Imports into an existing track save no track.json (nothing changed
    // there), but the local catalog and lesson rescue read it from cache.
    // Seed the known server track object when the cache has none. Seed
    // writes stay out of `saved`, so they never badge a track as new.
    const seededTracks: string[] = [];
    for (const path of saved) {
      const trackId = trackIdFromPath(path);
      if (!trackId || seededTracks.includes(trackId)) continue;
      seededTracks.push(trackId);
      const trackPath = trackId + "/track.json";
      if (oldTexts.has(trackPath) || trackPath in files) continue;
      const seed = seedTracks.find((candidate) => candidate.id === trackId);
      if (seed) await putSettingValue(fileKey(trackPath), JSON.stringify(seed));
    }
    const manifestByPath = new Map(oldFiles.map((f) => [f.path, f]));
    const now = Date.now();
    for (const path of saved) {
      manifestByPath.set(path, {
        path,
        size: files[path].length,
        mtimeMs: now,
        local: true,
      });
    }
    for (const trackId of seededTracks) {
      const trackPath = trackId + "/track.json";
      if (manifestByPath.has(trackPath)) continue;
      const seed = seedTracks.find((candidate) => candidate.id === trackId);
      if (seed) {
        manifestByPath.set(trackPath, {
          path: trackPath,
          size: JSON.stringify(seed).length,
          mtimeMs: now,
          local: true,
        });
      }
    }
    await putSettingValue(MANIFEST_KEY, {
      files: [...manifestByPath.values()].sort(byPath),
    });
    const markers = await getNewMarkers();
    const added = newContentIds(
      oldFiles.map((f) => f.path),
      [...oldFiles.map((f) => f.path), ...saved],
    );
    const savedTracks = new Set(
      saved
        .filter((p) => p.endsWith("/track.json"))
        .map((p) => trackIdFromPath(p))
        .filter((id): id is string => id !== null),
    );
    for (const id of added.tracks) {
      if (savedTracks.has(id)) markers.tracks.add(id);
    }
    for (const id of added.lessons) markers.lessons.add(id);
    await putSettingValue(NEW_TRACKS_KEY, [...markers.tracks].sort());
    await putSettingValue(NEW_LESSONS_KEY, [...markers.lessons].sort());
    return { saved: [...saved].sort(), rejected };
  });
}

async function responseMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === "string" && body.message.length > 0)
      return body.message;
  } catch {
    // Keep the fallback when the body is not JSON.
  }
  return fallback;
}

function fetchFailure(
  err: unknown,
  base: string,
  savedBaseUrl: string,
): ContentSyncResult {
  const name = err instanceof Error ? err.name : "";
  if (name === "TimeoutError" || name === "AbortError") {
    return {
      kind: "timeout",
      ok: false,
      message: "The companion took too long to answer. It may be busy.",
    };
  }
  return {
    kind: "unreachable",
    ok: false,
    message:
      "The companion did not answer at " +
      base +
      "." +
      (base !== savedBaseUrl
        ? " The saved address is " + savedBaseUrl + "."
        : "") +
      " Is it running?",
  };
}

async function catalogStatusFailure(
  response: Response,
): Promise<ContentSyncResult | null> {
  if (response.status === 401) {
    return {
      kind: "unauthorized",
      ok: false,
      message:
        "Companion rejected the saved token. Paste the token from its terminal again.",
    };
  }
  if (response.status === 403) {
    return {
      kind: "origin-not-allowed",
      ok: false,
      message:
        "Companion refused this page origin. Add it in companion.json and restart.",
    };
  }
  if (response.status === 400) {
    return {
      kind: "invalid",
      ok: false,
      message: await responseMessage(
        response,
        "Companion rejected the content catalog request.",
      ),
    };
  }
  if (!response.ok) {
    return {
      kind: "server-error",
      ok: false,
      message: await responseMessage(
        response,
        "Companion answered status " + response.status + ".",
      ),
    };
  }
  return null;
}

export function diffManifest(
  oldFiles: CompanionFileEntry[],
  newFiles: CompanionFileEntry[],
  cachedPaths: string[],
): { toFetch: CompanionFileEntry[]; toEvict: string[] } {
  const oldByPath = new Map(oldFiles.map((f) => [f.path, f]));
  const newByPath = new Map(newFiles.map((f) => [f.path, f]));
  const cached = new Set(cachedPaths);
  const toEvict: string[] = [];
  const evicted = new Set<string>();
  for (const path of cachedPaths) {
    if (evicted.has(path) || !oldByPath.has(path) || newByPath.has(path))
      continue;
    evicted.add(path);
    toEvict.push(path);
  }
  return {
    toFetch: newFiles.filter((entry) => {
      const prev = oldByPath.get(entry.path);
      return (
        !cached.has(entry.path) ||
        prev === undefined ||
        prev.size !== entry.size ||
        prev.mtimeMs !== entry.mtimeMs
      );
    }),
    toEvict,
  };
}

/**
 * Pull the companion's content catalog and cache each file in the settings
 * store. Overlapping calls are serialized so each reads the manifest written
 * by the previous one. Failed individual file fetches are omitted from the
 * saved manifest so a later sync retries them; a catalog failure fails the
 * whole sync.
 */
export function syncContentWithCompanion(
  baseUrl?: string,
  token?: string | null,
): Promise<ContentSyncResult> {
  return enqueue(() => syncContentOnce(baseUrl, token));
}

async function syncContentOnce(
  baseUrl?: string,
  token?: string | null,
): Promise<ContentSyncResult> {
  const resolved = token === undefined ? getCompanionToken() : token;
  const value = typeof resolved === "string" ? resolved.trim() : "";
  if (value.length === 0) {
    return {
      kind: "no-token",
      ok: false,
      message: "No companion token saved yet. Pair the companion first.",
    };
  }
  const savedBaseUrl = companionBaseUrl().replace(/\/+$/, "");
  const base = resolveCompanionSyncBaseUrl(
    baseUrl,
    companionStatus.url,
    savedBaseUrl,
  ).replace(/\/+$/, "");
  let response: Response;
  try {
    response = await companionFetch(base + "/content/catalog", {
      headers: { "x-stepwise-token": value },
      signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
    });
  } catch (err) {
    return fetchFailure(err, base, savedBaseUrl);
  }
  const statusProblem = await catalogStatusFailure(response);
  if (statusProblem) return statusProblem;
  let files: CompanionFileEntry[];
  try {
    const body = (await response.json()) as { files?: unknown };
    if (!Array.isArray(body.files)) throw new Error("missing files");
    files = parseEntries(body.files);
  } catch {
    return {
      kind: "invalid",
      ok: false,
      message: "Companion sent back an unreadable content catalog.",
    };
  }
  try {
    const { existed, files: oldFiles, texts } = await loadCachedContent();
    const cachedPaths = [...texts.keys()];
    const { toFetch } = diffManifest(oldFiles, files, cachedPaths);
    const newPaths = new Set(files.map((f) => f.path));
    const evictedPaths = oldFiles
      .filter((f) => !f.local)
      .map((f) => f.path)
      .filter((p) => !newPaths.has(p));
    const savedByPath = new Map<string, CompanionFileEntry>();
    for (const entry of oldFiles) {
      if (texts.has(entry.path) && (newPaths.has(entry.path) || entry.local)) {
        savedByPath.set(entry.path, entry);
      }
    }
    let fetched = 0;
    let skipped = 0;
    for (const entry of toFetch) {
      let fileResponse: Response;
      try {
        fileResponse = await companionFetch(
          base + "/content/file?path=" + encodeURIComponent(entry.path),
          {
            headers: { "x-stepwise-token": value },
            signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
          },
        );
      } catch {
        skipped++;
        continue;
      }
      if (!fileResponse.ok) {
        skipped++;
        continue;
      }
      let text: string;
      try {
        const body = (await fileResponse.json()) as {
          text?: unknown;
          path?: unknown;
        };
        if (typeof body.text !== "string" || body.path !== entry.path) {
          skipped++;
          continue;
        }
        text = body.text;
      } catch {
        skipped++;
        continue;
      }
      await putSettingValue(fileKey(entry.path), text);
      savedByPath.set(entry.path, entry);
      fetched++;
    }
    for (const path of evictedPaths) {
      await deleteSettingValue(fileKey(path));
    }
    const savedFiles = [...savedByPath.values()].sort(byPath);
    if (existed) {
      const markers = await getNewMarkers();
      const savedPaths = savedFiles.map((f) => f.path);
      const added = newContentIds(
        oldFiles.map((f) => f.path),
        savedPaths,
      );
      const savedTracks = new Set(
        savedPaths
          .filter((p) => p.endsWith("/track.json"))
          .map((p) => trackIdFromPath(p))
          .filter((id): id is string => id !== null),
      );
      for (const id of added.tracks) {
        if (savedTracks.has(id)) markers.tracks.add(id);
      }
      for (const id of added.lessons) markers.lessons.add(id);
      const evicted = contentIdsFromPaths(evictedPaths);
      const remainingTracks = new Set(
        savedPaths
          .map((p) => trackIdFromPath(p))
          .filter((id): id is string => id !== null),
      );
      for (const id of evicted.tracks) {
        if (!remainingTracks.has(id)) markers.tracks.delete(id);
      }
      for (const id of evicted.lessons) markers.lessons.delete(id);
      await putSettingValue(NEW_TRACKS_KEY, [...markers.tracks].sort());
      await putSettingValue(NEW_LESSONS_KEY, [...markers.lessons].sort());
    }
    await putSettingValue(MANIFEST_KEY, { files: savedFiles });
    return {
      kind: "ok",
      ok: true,
      fetched,
      removed: evictedPaths.length,
      total: savedFiles.length,
      skipped,
    };
  } catch (err) {
    return {
      kind: "local-error",
      ok: false,
      message:
        "Could not save synced content in this browser: " +
        (err instanceof Error ? err.message : String(err)),
    };
  }
}

function parseJsonObject(
  text: string | undefined,
): Record<string, unknown> | null {
  if (typeof text !== "string") return null;
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parseTrack(text: string | undefined): Track | null {
  const value = parseJsonObject(text);
  if (
    !value ||
    !nonEmptyString(value.id) ||
    !nonEmptyString(value.title) ||
    !Array.isArray(value.modules)
  ) {
    return null;
  }
  return value as unknown as Track;
}

function parseModule(text: string | undefined): Module | null {
  const value = parseJsonObject(text);
  if (
    !value ||
    !nonEmptyString(value.id) ||
    !nonEmptyString(value.title) ||
    !Array.isArray(value.lessons)
  ) {
    return null;
  }
  return value as unknown as Module;
}

function parseLesson(text: string | undefined): Lesson | null {
  const value = parseJsonObject(text);
  if (
    !value ||
    !nonEmptyString(value.id) ||
    !nonEmptyString(value.title) ||
    !Array.isArray(value.steps)
  ) {
    return null;
  }
  return value as unknown as Lesson;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export async function buildCompanionCatalog(
  knownTracks: Track[] = [],
): Promise<CompanionCatalog> {
  const { texts } = await loadCachedContent();
  const trackIds = new Set<string>();
  for (const path of [...texts.keys()].sort()) {
    const parts = path.split("/");
    if (parts.length === 2 && parts[1] === "track.json") trackIds.add(parts[0]);
  }
  // Browser imports into an existing track save only the changed files (no
  // track.json), so seed known server tracks too: their cached module and
  // lesson texts still contribute locally added lessons to the merge.
  for (const known of knownTracks) trackIds.add(known.id);
  const catalog: CompanionCatalog = [];
  for (const trackId of trackIds) {
    const track =
      parseTrack(texts.get(trackId + "/track.json")) ??
      knownTracks.find((known) => known.id === trackId);
    if (!track) continue;
    const modules: Module[] = [];
    const lessons: CompanionLessonMeta[] = [];
    const concepts: CompanionConceptMeta[] = [];
    for (const moduleId of stringList(track.modules)) {
      const mod = parseModule(
        texts.get(trackId + "/modules/" + moduleId + "/module.json"),
      );
      if (!mod) continue;
      modules.push(mod);
      for (const concept of Array.isArray(mod.concepts) ? mod.concepts : []) {
        if (
          !concept ||
          typeof concept !== "object" ||
          typeof concept.id !== "string"
        )
          continue;
        concepts.push({
          trackId,
          moduleId: mod.id,
          conceptId: concept.id,
          title: typeof concept.title === "string" ? concept.title : concept.id,
          prerequisites: stringList(concept.prerequisites),
          ...(typeof concept.probeLessonId === "string"
            ? { probeLessonId: concept.probeLessonId }
            : {}),
        });
      }
      for (const lessonId of stringList(mod.lessons)) {
        const lesson = parseLesson(
          texts.get(
            trackId + "/modules/" + moduleId + "/lessons/" + lessonId + ".json",
          ),
        );
        if (!lesson) continue;
        lessons.push({
          trackId,
          moduleId: mod.id,
          lessonId: lesson.id,
          title: lesson.title,
          minutes: typeof lesson.minutes === "number" ? lesson.minutes : 0,
          conceptId: typeof lesson.concept === "string" ? lesson.concept : "",
          prerequisites: stringList(lesson.prerequisites),
          ...(lesson.probe === true ? { probe: true } : {}),
        });
      }
    }
    catalog.push({ track, modules, lessons, concepts });
  }
  return catalog;
}

export async function loadContentOverlay(knownTracks: Track[]): Promise<{
  catalog: CompanionCatalog;
  markers: { tracks: Set<string>; lessons: Set<string> };
  readmeByTrack: Record<string, string>;
}> {
  await syncContentWithCompanion().catch(() => null);
  const [catalog, markers, { texts }] = await Promise.all([
    buildCompanionCatalog(knownTracks),
    getNewMarkers(),
    loadCachedContent(),
  ]);
  const readmeByTrack: Record<string, string> = {};
  for (const [path, text] of texts) {
    const match = /^([^/]+)\/README\.md$/.exec(path);
    if (match?.[1]) readmeByTrack[match[1]] = text;
  }
  return { catalog, markers, readmeByTrack };
}

export async function loadCompanionLesson(
  trackId: string,
  lessonId: string,
): Promise<{
  lesson: Lesson;
  module: Module;
  track: Track;
  nextLesson: { href: string; title: string } | null;
} | null> {
  const { texts } = await loadCachedContent();
  const track = parseTrack(texts.get(trackId + "/track.json"));
  if (!track) return null;
  const moduleIds = stringList(track.modules);
  let found: { lesson: Lesson; module: Module; moduleIndex: number } | null =
    null;
  for (let mi = 0; mi < moduleIds.length; mi++) {
    const moduleId = moduleIds[mi];
    const mod = parseModule(
      texts.get(trackId + "/modules/" + moduleId + "/module.json"),
    );
    if (!mod) continue;
    for (const candidate of stringList(mod.lessons)) {
      const lesson = parseLesson(
        texts.get(
          trackId + "/modules/" + moduleId + "/lessons/" + candidate + ".json",
        ),
      );
      if (!lesson) continue;
      if (candidate === lessonId) {
        found = { lesson, module: mod, moduleIndex: mi };
        break;
      }
    }
    if (found) break;
  }
  if (!found) return null;

  let nextId: string | null = null;
  let nextTitle: string | null = null;
  const inModule = stringList(found.module.lessons).indexOf(lessonId);
  for (const candidate of stringList(found.module.lessons).slice(
    inModule + 1,
  )) {
    const next = parseLesson(
      texts.get(
        trackId +
          "/modules/" +
          found.module.id +
          "/lessons/" +
          candidate +
          ".json",
      ),
    );
    if (next) {
      nextId = candidate;
      nextTitle = next.title;
      break;
    }
  }
  if (!nextId) {
    for (let mi = found.moduleIndex + 1; mi < moduleIds.length; mi++) {
      const moduleId = moduleIds[mi];
      const mod = parseModule(
        texts.get(trackId + "/modules/" + moduleId + "/module.json"),
      );
      if (!mod) continue;
      for (const candidate of stringList(mod.lessons)) {
        const next = parseLesson(
          texts.get(
            trackId +
              "/modules/" +
              moduleId +
              "/lessons/" +
              candidate +
              ".json",
          ),
        );
        if (next) {
          nextId = candidate;
          nextTitle = next.title;
          break;
        }
      }
      if (nextId) break;
    }
  }
  return {
    lesson: found.lesson,
    module: found.module,
    track,
    nextLesson: nextId
      ? {
          href: "/learn/" + track.id + "/" + nextId,
          title: nextTitle ?? nextId,
        }
      : null,
  };
}

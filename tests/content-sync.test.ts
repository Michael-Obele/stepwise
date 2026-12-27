import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as fakeIdb from "fake-indexeddb";
import type {
  CompanionCatalogTrack,
  CompanionFileEntry,
  MergeableTrack,
} from "../src/lib/runner/contentSync";

const globals = globalThis as unknown as Record<string, unknown>;

function installFakeIdb(): void {
  globals.window = globalThis;
  for (const [key, value] of Object.entries(fakeIdb)) {
    if (key === "indexedDB" || key.startsWith("IDB")) globals[key] = value;
  }
}
installFakeIdb();

const mockCompanionStatus: { url: string | null } = { url: null };
mock.module("../src/lib/runner/companionStatus.svelte", () => ({
  companionStatus: mockCompanionStatus,
}));

const realStore = await import("../src/lib/progress/store");
const {
  clearProgress,
  deleteSettingValue,
  getSettingValue,
  loadProgress,
  putSettingValue,
} = realStore;
let failMarkerWrite = false;
const originalPutSettingValue = realStore.putSettingValue;
mock.module("#lib/progress/store", () => ({
  ...realStore,
  putSettingValue: (key: string, value: unknown) => {
    if (
      failMarkerWrite &&
      (key === "contentSync:newTracks" || key === "contentSync:newLessons")
    ) {
      return Promise.reject(new Error("marker write failed"));
    }
    return originalPutSettingValue(key, value);
  },
}));
const {
  buildCompanionCatalog,
  clearSeenMarkers,
  diffManifest,
  getNewMarkers,
  loadCompanionLesson,
  markLessonSeen,
  mergeCompanionCatalog,
  newContentIds,
  saveLocalContent,
  syncContentWithCompanion,
} = await import("../src/lib/runner/contentSync");

const TOKEN = "content-sync-token-0123456789";
const TOKEN2 = "content-sync-token-rotated-987654321";

function installLocalStorage(): void {
  const values = new Map<string, string>();
  globals.localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, String(value));
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}
installLocalStorage();

function manifestKey(): string {
  return "contentSync:manifest";
}

function fileKey(path: string): string {
  return "contentSync:file:" + path;
}

async function seedCache(files: Record<string, string>): Promise<void> {
  const entries: CompanionFileEntry[] = Object.entries(files).map(
    ([path, text]) => ({
      path,
      size: Buffer.byteLength(text),
      mtimeMs: 1,
    }),
  );
  await putSettingValue(manifestKey(), { files: entries });
  for (const [path, text] of Object.entries(files)) {
    await putSettingValue(fileKey(path), text);
  }
}

async function clearContentCache(): Promise<void> {
  const { settings } = await loadProgress();
  for (const record of settings) {
    if (record.id.startsWith("contentSync:"))
      await deleteSettingValue(record.id);
  }
}

afterAll(async () => {
  mockCompanionStatus.url = null;
  mock.restore();
  await clearContentCache().catch(() => undefined);
  await clearProgress().catch(() => undefined);
  delete globals["window"];
  delete globals["localStorage"];
  delete globals["indexedDB"];
  for (const key of Object.keys(globals)) {
    if (key.startsWith("IDB")) delete globals[key];
  }
});

beforeEach(async () => {
  installFakeIdb();
  installLocalStorage();
  failMarkerWrite = false;
  await clearProgress();
  await clearContentCache();
  mockCompanionStatus.url = null;
});

describe("diffManifest", () => {
  const oldFiles: CompanionFileEntry[] = [
    { path: "a/track.json", size: 10, mtimeMs: 100 },
    { path: "a/b.json", size: 20, mtimeMs: 200 },
    { path: "a/gone.json", size: 30, mtimeMs: 300 },
    { path: "a/deleted.json", size: 50, mtimeMs: 500 },
  ];

  test("fetches new, changed-size, changed-mtime and uncached; evicts removed cached paths", () => {
    const newFiles: CompanionFileEntry[] = [
      { path: "a/track.json", size: 10, mtimeMs: 100 },
      { path: "a/b.json", size: 21, mtimeMs: 200 },
      { path: "a/gone.json", size: 30, mtimeMs: 301 },
      { path: "a/new.json", size: 40, mtimeMs: 400 },
    ];
    const result = diffManifest(oldFiles, newFiles, [
      "a/track.json",
      "a/b.json",
      "a/gone.json",
      "a/deleted.json",
      "a/orphan.json",
    ]);
    expect(result.toFetch).toEqual([
      { path: "a/b.json", size: 21, mtimeMs: 200 },
      { path: "a/gone.json", size: 30, mtimeMs: 301 },
      { path: "a/new.json", size: 40, mtimeMs: 400 },
    ]);
    expect(result.toEvict).toEqual(["a/deleted.json"]);
  });

  test("an uncached unchanged entry is fetched, and eviction ignores uncached old entries", () => {
    const result = diffManifest(oldFiles, [oldFiles[0]!], []);
    expect(result.toFetch).toEqual([oldFiles[0]!]);
    expect(result.toEvict).toEqual([]);
  });

  test("does not mutate its inputs", () => {
    const newFiles: CompanionFileEntry[] = [
      { path: "a/track.json", size: 10, mtimeMs: 100 },
      { path: "a/new.json", size: 40, mtimeMs: 400 },
    ];
    const oldCopy = JSON.stringify(oldFiles);
    const newCopy = JSON.stringify(newFiles);
    const cached = ["a/track.json"];
    diffManifest(oldFiles, newFiles, cached);
    expect(JSON.stringify(oldFiles)).toBe(oldCopy);
    expect(JSON.stringify(newFiles)).toBe(newCopy);
  });
});

describe("newContentIds", () => {
  const oldPaths = [
    "go/track.json",
    "go/modules/01-base/module.json",
    "go/modules/01-base/lessons/01-hello.json",
    "removed/track.json",
  ];

  test("detects an added track once, with sorted deduped ids", () => {
    const result = newContentIds(oldPaths, [
      ...oldPaths,
      "rust/track.json",
      "rust/README.md",
      "rust/modules/01-base/module.json",
      "rust/modules/01-base/lessons/01-start.json",
    ]);
    expect(result.tracks).toEqual(["rust"]);
    expect(result.lessons).toEqual(["rust/01-start"]);
  });

  test("detects an added lesson in an existing track", () => {
    const result = newContentIds(oldPaths, [
      ...oldPaths,
      "go/modules/01-base/lessons/02-vars.json",
    ]);
    expect(result.tracks).toEqual([]);
    expect(result.lessons).toEqual(["go/02-vars"]);
  });

  test("returns empty sets when unchanged and ignores removed ids", () => {
    expect(newContentIds(oldPaths, [...oldPaths].reverse())).toEqual({
      tracks: [],
      lessons: [],
    });
    expect(newContentIds(oldPaths, ["go/track.json"])).toEqual({
      tracks: [],
      lessons: [],
    });
  });
});

describe("clearSeenMarkers", () => {
  test("removes the seen lesson and clears the track only when its last new lesson clears", () => {
    const initial = {
      tracks: new Set(["go", "rust"]),
      lessons: new Set(["go/01-hello", "go/02-vars", "rust/01-start"]),
    };
    const first = clearSeenMarkers(initial, "go", "01-hello");
    expect([...first.tracks].sort()).toEqual(["go", "rust"]);
    expect([...first.lessons].sort()).toEqual(["go/02-vars", "rust/01-start"]);
    const second = clearSeenMarkers(first, "go", "02-vars");
    expect([...second.tracks].sort()).toEqual(["rust"]);
    expect([...second.lessons]).toEqual(["rust/01-start"]);
    expect([...initial.lessons].sort()).toEqual([
      "go/01-hello",
      "go/02-vars",
      "rust/01-start",
    ]);
  });

  test("a track with no remaining new lessons clears on seeing its only lesson", () => {
    const result = clearSeenMarkers(
      { tracks: new Set(["go"]), lessons: new Set(["go/01-hello"]) },
      "go",
      "01-hello",
    );
    expect(result.tracks.size).toBe(0);
    expect(result.lessons.size).toBe(0);
  });
});

const TRACK = JSON.stringify({
  schema: 1,
  id: "go",
  title: "Go",
  languageVersion: "1.22",
  profile: "go-run",
  modules: ["01-base", "02-next", "03-broken"],
});
const MOD1 = JSON.stringify({
  schema: 1,
  id: "01-base",
  title: "Base",
  outcome: "Basics",
  concepts: [{ id: "hello", title: "Hello", prerequisites: [] }],
  lessons: ["01-hello", "02-vars"],
});
const MOD2 = JSON.stringify({
  schema: 1,
  id: "02-next",
  title: "Next",
  outcome: "Loops",
  concepts: [
    {
      id: "loops",
      title: "Loops",
      prerequisites: ["hello"],
      probeLessonId: "03-loop",
    },
  ],
  lessons: ["03-loop"],
});
const L1 = JSON.stringify({
  schema: 1,
  id: "01-hello",
  title: "Hello",
  concept: "hello",
  prerequisites: [],
  minutes: 5,
  steps: [],
  sources: [],
});
const L2 = JSON.stringify({
  schema: 1,
  id: "02-vars",
  title: "Variables",
  concept: "hello",
  prerequisites: ["hello"],
  minutes: 7,
  probe: true,
  steps: [],
  sources: [],
});
const L3 = JSON.stringify({
  schema: 1,
  id: "03-loop",
  title: "Loops",
  concept: "loops",
  prerequisites: ["hello"],
  minutes: 9,
  steps: [],
  sources: [],
});

function lessonFixture(): Record<string, string> {
  return {
    "go/track.json": TRACK,
    "go/modules/01-base/module.json": MOD1,
    "go/modules/01-base/lessons/01-hello.json": L1,
    "go/modules/01-base/lessons/02-vars.json": L2,
    "go/modules/02-next/module.json": MOD2,
    "go/modules/02-next/lessons/03-loop.json": L3,
    "go/modules/03-broken/module.json": "{not json",
    "broken/track.json": "{not json",
  };
}

describe("buildCompanionCatalog", () => {
  test("builds per-track catalog from cached texts and skips unparseable tracks and pieces", async () => {
    await seedCache(lessonFixture());
    const catalog = await buildCompanionCatalog();
    expect(catalog).toHaveLength(1);
    const entry = catalog[0]!;
    expect(entry.track.id).toBe("go");
    expect(entry.modules.map((m) => m.id)).toEqual(["01-base", "02-next"]);
    expect(entry.lessons.map((l) => l.lessonId)).toEqual([
      "01-hello",
      "02-vars",
      "03-loop",
    ]);
    expect(entry.lessons[1]).toMatchObject({
      trackId: "go",
      moduleId: "01-base",
      title: "Variables",
      minutes: 7,
      conceptId: "hello",
      prerequisites: ["hello"],
      probe: true,
    });
    expect(entry.concepts.map((c) => c.conceptId)).toEqual(["hello", "loops"]);
    expect(entry.concepts[1]).toMatchObject({
      trackId: "go",
      moduleId: "02-next",
      title: "Loops",
      prerequisites: ["hello"],
      probeLessonId: "03-loop",
    });
  });

  test("empty cache gives an empty catalog", async () => {
    expect(await buildCompanionCatalog()).toEqual([]);
  });

  test("skips malformed JSON objects and malformed manifest paths", async () => {
    await seedCache({
      "go/track.json": TRACK,
      "go/modules/01-base/module.json": MOD1,
      "go/modules/01-base/lessons/01-hello.json": JSON.stringify({
        title: "No id",
        steps: [],
      }),
      "go/modules/01-base/lessons/02-vars.json": L2,
      "bad-id/track.json": JSON.stringify({ title: "No id", modules: [] }),
      "bad-object": '{"id":"x"}',
    });
    const catalog = await buildCompanionCatalog();
    expect(catalog).toHaveLength(1);
    expect(catalog[0]!.lessons.map((l) => l.lessonId)).toEqual(["02-vars"]);
    expect(await loadCompanionLesson("bad-id", "01-hello")).toBeNull();
    expect(await loadCompanionLesson("go", "01-hello")).toBeNull();
  });
});

describe("loadCompanionLesson", () => {
  test("computes next lesson in catalog order including across a module boundary", async () => {
    await seedCache(lessonFixture());
    const first = await loadCompanionLesson("go", "01-hello");
    expect(first).not.toBeNull();
    expect(first!.lesson.title).toBe("Hello");
    expect(first!.module.id).toBe("01-base");
    expect(first!.track.id).toBe("go");
    expect(first!.nextLesson).toEqual({
      href: "/learn/go/02-vars",
      title: "Variables",
    });

    const boundary = await loadCompanionLesson("go", "02-vars");
    expect(boundary!.nextLesson).toEqual({
      href: "/learn/go/03-loop",
      title: "Loops",
    });

    const last = await loadCompanionLesson("go", "03-loop");
    expect(last!.nextLesson).toBeNull();
  });

  test("returns null when the track, lesson or module is missing or unparseable", async () => {
    await seedCache(lessonFixture());
    expect(await loadCompanionLesson("go", "not-there")).toBeNull();
    expect(await loadCompanionLesson("broken", "01-hello")).toBeNull();
    await deleteSettingValue(fileKey("go/track.json"));
    expect(await loadCompanionLesson("go", "01-hello")).toBeNull();
  });
});

let syncServer: ReturnType<typeof Bun.serve> | null = null;
let syncServerCatalog: CompanionFileEntry[] = [];
let syncServerTexts = new Map<string, string>();
let syncServerMode: "ok" | "unauthorized" | "forbidden" | "invalid" | "error" =
  "ok";
let syncFailPath: string | null = null;
let fileRequests: string[] = [];
let fileGate: { path: string; promise: Promise<void> } | null = null;
let acceptedTokens = new Set<string>([TOKEN]);
let seenTokens: string[] = [];

function startContentServer(): string {
  syncServerCatalog = [];
  syncServerTexts = new Map();
  syncServerMode = "ok";
  syncFailPath = null;
  fileRequests = [];
  fileGate = null;
  acceptedTokens = new Set([TOKEN]);
  seenTokens = [];
  syncServer = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const sentToken = req.headers.get("x-stepwise-token") ?? "";
      seenTokens.push(sentToken);
      if (!acceptedTokens.has(sentToken)) {
        return Response.json(
          {
            error: "unauthorized",
            message: "Missing or wrong x-stepwise-token header.",
          },
          { status: 401 },
        );
      }
      if (syncServerMode === "unauthorized") {
        return Response.json(
          {
            error: "unauthorized",
            message: "Missing or wrong x-stepwise-token header.",
          },
          { status: 401 },
        );
      }
      if (syncServerMode === "forbidden") {
        return Response.json(
          { error: "origin-not-allowed", message: "Origin is not allowed." },
          { status: 403 },
        );
      }
      if (syncServerMode === "invalid") {
        return Response.json(
          { error: "invalid", message: "Bad catalog." },
          { status: 400 },
        );
      }
      if (syncServerMode === "error") {
        return Response.json(
          {
            error: "catalog-failed",
            message: "Could not read the content folder.",
          },
          { status: 500 },
        );
      }
      if (url.pathname === "/content/catalog" && req.method === "GET") {
        return Response.json({ files: syncServerCatalog });
      }
      if (url.pathname === "/content/file" && req.method === "GET") {
        const path = url.searchParams.get("path") ?? "";
        fileRequests.push(path);
        if (fileGate && path === fileGate.path) await fileGate.promise;
        if (path === syncFailPath) {
          return Response.json(
            { error: "file-too-large", message: "File is over 1 MB." },
            { status: 413 },
          );
        }
        const text = syncServerTexts.get(path);
        if (text === undefined) {
          return Response.json(
            { error: "not-found", message: "Content file not found." },
            { status: 404 },
          );
        }
        const entry = syncServerCatalog.find((f) => f.path === path);
        return Response.json({
          path,
          text,
          size: entry?.size ?? Buffer.byteLength(text),
          mtimeMs: entry?.mtimeMs ?? 1,
        });
      }
      return new Response("not found", { status: 404 });
    },
  });
  return "http://127.0.0.1:" + syncServer.port;
}

function stopContentServer(): void {
  syncServer?.stop(true);
  syncServer = null;
}

describe("syncContentWithCompanion", () => {
  test("requires a token", async () => {
    const result = await syncContentWithCompanion("http://127.0.0.1:1", null);
    expect(result.kind).toBe("no-token");
  });

  test("maps catalog failures to plain error kinds", async () => {
    const base = startContentServer();
    try {
      for (const [mode, kind] of [
        ["unauthorized", "unauthorized"],
        ["forbidden", "origin-not-allowed"],
        ["invalid", "invalid"],
        ["error", "server-error"],
      ] as const) {
        syncServerMode = mode;
        const result = await syncContentWithCompanion(base, TOKEN);
        expect(result.kind).toBe(kind);
      }
      syncServerMode = "ok";
      const port = syncServer!.port;
      stopContentServer();
      expect(
        (await syncContentWithCompanion("http://127.0.0.1:" + port, TOKEN))
          .kind,
      ).toBe("unreachable");
      const originalFetch = globalThis.fetch;
      try {
        globalThis.fetch = (() =>
          Promise.reject(
            Object.assign(new Error("aborted"), { name: "TimeoutError" }),
          )) as typeof fetch;
        expect(
          (await syncContentWithCompanion("http://127.0.0.1:1", TOKEN)).kind,
        ).toBe("timeout");
      } finally {
        globalThis.fetch = originalFetch;
      }
    } finally {
      stopContentServer();
    }
  });

  test("new markers seed silently on first sync, union later additions, and clear on eviction or seen", async () => {
    const base = startContentServer();
    try {
      const trackPath = "go/track.json";
      const lessonPath = "go/modules/01-base/lessons/01-hello.json";
      syncServerCatalog = [
        { path: trackPath, size: TRACK.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(trackPath, TRACK);
      await syncContentWithCompanion(base, TOKEN);
      expect(await getNewMarkers()).toEqual({
        tracks: new Set(),
        lessons: new Set(),
      });

      const addedLessonPath = "go/modules/01-base/lessons/02-vars.json";
      const rustTrackPath = "rust/track.json";
      syncServerCatalog = [
        { path: trackPath, size: TRACK.length, mtimeMs: 100 },
        { path: lessonPath, size: L1.length, mtimeMs: 100 },
        { path: addedLessonPath, size: L2.length, mtimeMs: 100 },
        { path: rustTrackPath, size: TRACK.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(lessonPath, L1);
      syncServerTexts.set(addedLessonPath, L2);
      syncServerTexts.set(rustTrackPath, TRACK);
      await syncContentWithCompanion(base, TOKEN);
      expect(await getNewMarkers()).toEqual({
        tracks: new Set(["rust"]),
        lessons: new Set(["go/01-hello", "go/02-vars"]),
      });

      syncServerCatalog = syncServerCatalog.filter(
        (f) => f.path !== rustTrackPath,
      );
      await syncContentWithCompanion(base, TOKEN);
      expect((await getNewMarkers()).tracks).toEqual(new Set());
      expect((await getNewMarkers()).lessons).toEqual(
        new Set(["go/01-hello", "go/02-vars"]),
      );

      await markLessonSeen("go", "01-hello");
      expect((await getNewMarkers()).lessons).toEqual(new Set(["go/02-vars"]));
      await markLessonSeen("go", "02-vars");
      expect(await getNewMarkers()).toEqual({
        tracks: new Set(),
        lessons: new Set(),
      });
    } finally {
      stopContentServer();
    }
  });

  test("fetches, caches, retries skipped files, refetches changes, and evicts removed paths", async () => {
    const base = startContentServer();
    try {
      syncServerCatalog = [
        { path: "go/track.json", size: TRACK.length, mtimeMs: 100 },
        {
          path: "go/modules/01-base/lessons/01-hello.json",
          size: L1.length,
          mtimeMs: 100,
        },
      ];
      syncServerTexts.set("go/track.json", TRACK);
      syncServerTexts.set("go/modules/01-base/lessons/01-hello.json", L1);
      syncFailPath = "go/modules/01-base/lessons/01-hello.json";

      const first = await syncContentWithCompanion(base, TOKEN);
      expect(first).toEqual({
        kind: "ok",
        ok: true,
        fetched: 1,
        removed: 0,
        total: 1,
        skipped: 1,
      });
      expect(await getSettingValue<string>(fileKey("go/track.json"))).toBe(
        TRACK,
      );
      expect(
        await getSettingValue<string>(
          fileKey("go/modules/01-base/lessons/01-hello.json"),
        ),
      ).toBeUndefined();
      expect(
        (await getSettingValue<{ files: CompanionFileEntry[] }>(manifestKey()))!
          .files,
      ).toEqual([{ path: "go/track.json", size: TRACK.length, mtimeMs: 100 }]);

      syncFailPath = null;
      const second = await syncContentWithCompanion(base, TOKEN);
      expect(second).toEqual({
        kind: "ok",
        ok: true,
        fetched: 1,
        removed: 0,
        total: 2,
        skipped: 0,
      });
      expect(fileRequests).toEqual([
        "go/modules/01-base/lessons/01-hello.json",
        "go/track.json",
        "go/modules/01-base/lessons/01-hello.json",
      ]);

      const third = await syncContentWithCompanion(base, TOKEN);
      expect(third).toEqual({
        kind: "ok",
        ok: true,
        fetched: 0,
        removed: 0,
        total: 2,
        skipped: 0,
      });

      syncServerCatalog[1] = {
        path: "go/modules/01-base/lessons/01-hello.json",
        size: L1.length + 1,
        mtimeMs: 101,
      };
      const fourth = await syncContentWithCompanion(base, TOKEN);
      expect(fourth.fetched).toBe(1);

      syncServerCatalog = [
        { path: "go/track.json", size: TRACK.length, mtimeMs: 100 },
      ];
      const fifth = await syncContentWithCompanion(base, TOKEN);
      expect(fifth).toEqual({
        kind: "ok",
        ok: true,
        fetched: 0,
        removed: 1,
        total: 1,
        skipped: 0,
      });
      expect(
        await getSettingValue<string>(
          fileKey("go/modules/01-base/lessons/01-hello.json"),
        ),
      ).toBeUndefined();
      const catalog = await buildCompanionCatalog();
      expect(catalog).toHaveLength(1);
      expect(catalog[0]!.lessons).toEqual([]);
    } finally {
      stopContentServer();
    }
  });

  test("overlapping syncs are serialized and preserve the union manifest", async () => {
    const base = startContentServer();
    try {
      const aPath = "go/track.json";
      const bPath = "go/modules/01-base/lessons/01-hello.json";
      const cPath = "go/modules/01-base/lessons/02-vars.json";
      syncServerCatalog = [{ path: aPath, size: TRACK.length, mtimeMs: 100 }];
      syncServerTexts.set(aPath, TRACK);
      expect((await syncContentWithCompanion(base, TOKEN)).kind).toBe("ok");

      let release!: () => void;
      fileGate = {
        path: bPath,
        promise: new Promise<void>((resolve) => {
          release = resolve;
        }),
      };
      syncServerCatalog = [
        { path: aPath, size: TRACK.length, mtimeMs: 100 },
        { path: bPath, size: L1.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(bPath, L1);
      const first = syncContentWithCompanion(base, TOKEN);
      const deadline = Date.now() + 2000;
      while (!fileRequests.includes(bPath) && Date.now() < deadline)
        await Bun.sleep(10);
      expect(fileRequests).toContain(bPath);

      syncServerCatalog = [
        { path: aPath, size: TRACK.length, mtimeMs: 100 },
        { path: bPath, size: L1.length, mtimeMs: 100 },
        { path: cPath, size: L2.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(cPath, L2);
      const second = syncContentWithCompanion(base, TOKEN);
      release();
      const [firstResult, secondResult] = await Promise.all([first, second]);
      expect(firstResult).toEqual({
        kind: "ok",
        ok: true,
        fetched: 1,
        removed: 0,
        total: 2,
        skipped: 0,
      });
      expect(secondResult).toEqual({
        kind: "ok",
        ok: true,
        fetched: 1,
        removed: 0,
        total: 3,
        skipped: 0,
      });
      const manifest = (await getSettingValue<{ files: CompanionFileEntry[] }>(
        manifestKey(),
      ))!.files.map((f) => f.path);
      expect(manifest).toEqual([aPath, bPath, cPath].sort());
      expect(await getSettingValue<string>(fileKey(bPath))).toBe(L1);
      expect(await getSettingValue<string>(fileKey(cPath))).toBe(L2);
    } finally {
      stopContentServer();
    }
  });

  test("evicted markers clear even when the cached text vanished first", async () => {
    const base = startContentServer();
    try {
      const trackPath = "go/track.json";
      const lessonPath = "go/modules/01-base/lessons/01-hello.json";
      const addedPath = "go/modules/01-base/lessons/02-vars.json";
      syncServerCatalog = [
        { path: trackPath, size: TRACK.length, mtimeMs: 100 },
        { path: lessonPath, size: L1.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(trackPath, TRACK);
      syncServerTexts.set(lessonPath, L1);
      await syncContentWithCompanion(base, TOKEN);

      syncServerCatalog = [
        ...syncServerCatalog,
        { path: addedPath, size: L2.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(addedPath, L2);
      await syncContentWithCompanion(base, TOKEN);
      expect((await getNewMarkers()).lessons).toEqual(new Set(["go/02-vars"]));

      await deleteSettingValue(fileKey(addedPath));
      syncServerCatalog = syncServerCatalog.filter((f) => f.path !== addedPath);
      const result = await syncContentWithCompanion(base, TOKEN);
      expect(result.kind).toBe("ok");
      expect((await getNewMarkers()).lessons).toEqual(new Set());
    } finally {
      stopContentServer();
    }
  });

  test("overlapping sync and markLessonSeen keeps the cleared marker cleared", async () => {
    const base = startContentServer();
    try {
      const trackPath = "go/track.json";
      const lessonPath = "go/modules/01-base/lessons/01-hello.json";
      const addedPath = "go/modules/01-base/lessons/02-vars.json";
      syncServerCatalog = [
        { path: trackPath, size: TRACK.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(trackPath, TRACK);
      await syncContentWithCompanion(base, TOKEN);

      syncServerCatalog = [
        ...syncServerCatalog,
        { path: lessonPath, size: L1.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(lessonPath, L1);
      await syncContentWithCompanion(base, TOKEN);
      expect((await getNewMarkers()).lessons).toEqual(new Set(["go/01-hello"]));

      syncServerCatalog = [
        ...syncServerCatalog,
        { path: addedPath, size: L2.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(addedPath, L2);
      let release!: () => void;
      fileGate = {
        path: addedPath,
        promise: new Promise<void>((resolve) => {
          release = resolve;
        }),
      };
      const sync = syncContentWithCompanion(base, TOKEN);
      const deadline = Date.now() + 2000;
      while (!fileRequests.includes(addedPath) && Date.now() < deadline)
        await Bun.sleep(10);
      expect(fileRequests).toContain(addedPath);

      const seen = markLessonSeen("go", "01-hello");
      release();
      const [syncResult] = await Promise.all([sync, seen]);
      expect(syncResult.kind).toBe("ok");
      expect(await getNewMarkers()).toEqual({
        tracks: new Set(),
        lessons: new Set(["go/02-vars"]),
      });
    } finally {
      stopContentServer();
    }
  });

  test("markers follow saved files, not catalog entries that were skipped", async () => {
    const base = startContentServer();
    try {
      const trackPath = "go/track.json";
      const lessonPath = "go/modules/01-base/lessons/01-hello.json";
      const addedLessonPath = "go/modules/01-base/lessons/02-vars.json";
      const rustTrackPath = "rust/track.json";
      syncServerCatalog = [
        { path: trackPath, size: TRACK.length, mtimeMs: 100 },
        { path: lessonPath, size: L1.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(trackPath, TRACK);
      syncServerTexts.set(lessonPath, L1);
      syncFailPath = lessonPath;
      await syncContentWithCompanion(base, TOKEN);
      expect(await getNewMarkers()).toEqual({
        tracks: new Set(),
        lessons: new Set(),
      });

      syncFailPath = null;
      syncServerCatalog = [
        ...syncServerCatalog,
        { path: addedLessonPath, size: L2.length, mtimeMs: 100 },
        { path: rustTrackPath, size: TRACK.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(addedLessonPath, L2);
      await syncContentWithCompanion(base, TOKEN);
      expect((await getNewMarkers()).lessons).toEqual(
        new Set(["go/01-hello", "go/02-vars"]),
      );
      expect((await getNewMarkers()).tracks).toEqual(new Set());

      syncServerTexts.set(rustTrackPath, TRACK);
      await syncContentWithCompanion(base, TOKEN);
      expect((await getNewMarkers()).tracks).toEqual(new Set(["rust"]));
    } finally {
      stopContentServer();
    }
  });

  test("marker writes precede the manifest so a failed marker write leaves the old manifest to recompute", async () => {
    const base = startContentServer();
    try {
      const trackPath = "go/track.json";
      const lessonPath = "go/modules/01-base/lessons/01-hello.json";
      syncServerCatalog = [
        { path: trackPath, size: TRACK.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(trackPath, TRACK);
      await syncContentWithCompanion(base, TOKEN);

      syncServerCatalog = [
        ...syncServerCatalog,
        { path: lessonPath, size: L1.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(lessonPath, L1);
      failMarkerWrite = true;
      const failed = await syncContentWithCompanion(base, TOKEN);
      expect(failed.kind).toBe("local-error");
      expect(
        (await getSettingValue<{ files: CompanionFileEntry[] }>(
          manifestKey(),
        ))!.files.map((f) => f.path),
      ).toEqual([trackPath]);
      expect(await getNewMarkers()).toEqual({
        tracks: new Set(),
        lessons: new Set(),
      });

      failMarkerWrite = false;
      const recovered = await syncContentWithCompanion(base, TOKEN);
      expect(recovered.kind).toBe("ok");
      expect(
        (await getSettingValue<{ files: CompanionFileEntry[] }>(
          manifestKey(),
        ))!.files.map((f) => f.path),
      ).toEqual([lessonPath, trackPath]);
      expect((await getNewMarkers()).lessons).toEqual(new Set(["go/01-hello"]));
    } finally {
      stopContentServer();
    }
  });

  test("queued sync resolves the default token at execution time", async () => {
    const base = startContentServer();
    try {
      const trackPath = "go/track.json";
      syncServerCatalog = [
        { path: trackPath, size: TRACK.length, mtimeMs: 100 },
      ];
      syncServerTexts.set(trackPath, TRACK);
      acceptedTokens = new Set([TOKEN, TOKEN2]);
      localStorage.setItem("stepwise-companion-token", TOKEN);
      let release!: () => void;
      fileGate = {
        path: trackPath,
        promise: new Promise<void>((resolve) => {
          release = resolve;
        }),
      };
      const first = syncContentWithCompanion(base);
      const deadline = Date.now() + 2000;
      while (!fileRequests.includes(trackPath) && Date.now() < deadline)
        await Bun.sleep(10);
      expect(fileRequests).toContain(trackPath);

      const second = syncContentWithCompanion(base);
      localStorage.setItem("stepwise-companion-token", TOKEN2);
      release();
      const [firstResult, secondResult] = await Promise.all([first, second]);
      expect(firstResult.kind).toBe("ok");
      expect(secondResult.kind).toBe("ok");
      expect(seenTokens[0]).toBe(TOKEN);
      expect(seenTokens).toContain(TOKEN2);
    } finally {
      stopContentServer();
    }
  });
});

describe("mergeCompanionCatalog", () => {
  function track(
    id: string,
    title: string,
    modules: string[] = [],
  ): MergeableTrack["track"] {
    return {
      schema: 1,
      id,
      title,
      languageVersion: "1.0",
      profile: "python-run",
      modules,
    };
  }
  function mod(
    id: string,
    title: string,
    lessons: string[] = [],
  ): MergeableTrack["modules"][number] {
    return {
      schema: 1,
      id,
      title,
      outcome: title + " outcome",
      concepts: [],
      lessons,
    };
  }
  function serverEntry(): MergeableTrack {
    return {
      track: track("go", "Go", ["01-base"]),
      modules: [mod("01-base", "Base", ["01-hello"])],
      concepts: [
        {
          trackId: "go",
          moduleId: "01-base",
          conceptId: "hello",
          title: "Server Hello",
          prerequisites: [],
        },
      ],
      lessons: [
        {
          trackId: "go",
          moduleId: "01-base",
          lessonId: "01-hello",
          title: "Server Hello",
          minutes: 5,
          conceptId: "hello",
          prerequisites: [],
        },
      ],
      error: null,
    };
  }
  function companionEntry(id: string, title: string): CompanionCatalogTrack {
    return {
      track: track(id, title, ["01-base"]),
      modules: [mod("01-base", "Base", ["01-hello"])],
      concepts: [
        {
          trackId: id,
          moduleId: "01-base",
          conceptId: "hello",
          title: "Companion Hello",
          prerequisites: [],
        },
      ],
      lessons: [
        {
          trackId: id,
          moduleId: "01-base",
          lessonId: "01-hello",
          title: "Companion Hello",
          minutes: 9,
          conceptId: "hello",
          prerequisites: [],
        },
      ],
    };
  }

  test("appends companion-only tracks after server tracks in companion order", () => {
    const server = [serverEntry()];
    const companion = [
      companionEntry("zig", "Zig"),
      companionEntry("rust", "Rust"),
    ];
    const merged = mergeCompanionCatalog(server, companion);
    expect(merged.map((item) => item.track.id)).toEqual(["go", "zig", "rust"]);
    expect(merged.map((item) => item.fromCompanion)).toEqual([
      false,
      true,
      true,
    ]);
    expect(merged.map((item) => item.error)).toEqual([null, null, null]);
    expect(
      merged[1]!.lessons.map((l) => [l.lessonId, l.fromCompanion]),
    ).toEqual([["01-hello", true]]);
    expect(
      merged[0]!.lessons.map((l) => [l.lessonId, l.fromCompanion]),
    ).toEqual([["01-hello", false]]);
  });

  test("appends companion-only lessons, modules and concepts into a server track; server wins collisions", () => {
    const server = serverEntry();
    server.error = "unreadable file";
    const companion = companionEntry("go", "Companion Go");
    companion.track.modules = ["01-base", "02-next"];
    companion.modules.push(mod("02-next", "Next", ["02-vars"]));
    companion.concepts.push({
      trackId: "go",
      moduleId: "02-next",
      conceptId: "loops",
      title: "Loops",
      prerequisites: ["hello"],
    });
    companion.lessons.push({
      trackId: "go",
      moduleId: "02-next",
      lessonId: "02-vars",
      title: "Variables",
      minutes: 7,
      conceptId: "loops",
      prerequisites: ["hello"],
    });
    const merged = mergeCompanionCatalog([server], [companion]);
    expect(merged).toHaveLength(1);
    const item = merged[0]!;
    expect(item.track.title).toBe("Go");
    expect(item.error).toBe("unreadable file");
    expect(item.fromCompanion).toBe(false);
    expect(item.modules.map((m) => m.id)).toEqual(["01-base", "02-next"]);
    expect(item.concepts.map((c) => [c.conceptId, c.title])).toEqual([
      ["hello", "Server Hello"],
      ["loops", "Loops"],
    ]);
    expect(
      item.lessons.map((l) => [
        l.lessonId,
        l.title,
        l.minutes,
        l.fromCompanion,
      ]),
    ).toEqual([
      ["01-hello", "Server Hello", 5, false],
      ["02-vars", "Variables", 7, true],
    ]);
  });

  test("does not mutate inputs and preserves server track order", () => {
    const server = [
      serverEntry(),
      { ...serverEntry(), track: track("rust", "Rust") },
    ];
    const companion = [
      companionEntry("go", "Companion Go"),
      companionEntry("zig", "Zig"),
    ];
    const before = JSON.stringify({ server, companion });
    const merged = mergeCompanionCatalog(server, companion);
    expect(merged.map((item) => item.track.id)).toEqual(["go", "rust", "zig"]);
    expect(JSON.stringify({ server, companion })).toBe(before);
  });
});

describe("saveLocalContent", () => {
  test("saves imported files in browser storage: catalog, lesson load, and new markers", async () => {
    const files = lessonFixture();
    delete files["go/modules/03-broken/module.json"];
    delete files["broken/track.json"];
    const result = await saveLocalContent(files);
    expect(result.rejected).toEqual([]);
    expect(result.saved).toEqual(Object.keys(files).sort());

    const catalog = await buildCompanionCatalog();
    expect(catalog.map((c) => c.track.id)).toEqual(["go"]);
    expect(catalog[0]!.lessons.map((l) => l.lessonId)).toEqual([
      "01-hello",
      "02-vars",
      "03-loop",
    ]);

    const loaded = await loadCompanionLesson("go", "01-hello");
    expect(loaded?.lesson.title).toBe("Hello");
    expect(loaded?.nextLesson?.href).toBe("/learn/go/02-vars");

    expect(await getNewMarkers()).toEqual({
      tracks: new Set(["go"]),
      lessons: new Set(["go/01-hello", "go/02-vars", "go/03-loop"]),
    });
  });

  test("rejects non-content paths and saves the rest", async () => {
    const result = await saveLocalContent({
      "go/track.json": TRACK,
      "../../etc/passwd": "nope",
      "go/evil.js": "nope",
    });
    expect(result.saved).toEqual(["go/track.json"]);
    expect(result.rejected.map((r) => r.path)).toEqual([
      "../../etc/passwd",
      "go/evil.js",
    ]);
    expect(await getSettingValue(fileKey("../../etc/passwd"))).toBeUndefined();
  });

  test("local files survive a companion sync that does not serve them", async () => {
    await saveLocalContent(lessonFixture());
    const base = startContentServer();
    try {
      syncServerCatalog = [];
      syncServerTexts = new Map();
      const result = await syncContentWithCompanion(base, TOKEN);
      expect(result.kind).toBe("ok");
    } finally {
      stopContentServer();
    }
    const catalog = await buildCompanionCatalog();
    expect(catalog.map((c) => c.track.id)).toEqual(["go"]);
    expect(catalog[0]!.lessons.map((l) => l.lessonId)).toEqual([
      "01-hello",
      "02-vars",
      "03-loop",
    ]);
    expect(await loadCompanionLesson("go", "02-vars")).not.toBeNull();
  });
});

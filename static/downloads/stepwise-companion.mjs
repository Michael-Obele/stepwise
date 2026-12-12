// @bun
// companion/index.ts
import { randomBytes } from "crypto";
import { existsSync } from "fs";
import { mkdir as mkdir2, readFile, stat, writeFile as writeFile2 } from "fs/promises";
import { homedir } from "os";
import { dirname as dirname2, join as join2, resolve as resolve2 } from "path";

// src/lib/runner/profiles.ts
import { createHash } from "crypto";
import { spawn } from "child_process";
import { mkdtemp, mkdir, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { dirname, join, resolve, sep } from "path";
var INSTALL_URLS = {
  "dart-run": "https://dart.dev/get-dart",
  "dart-test": "https://dart.dev/get-dart",
  "go-run": "https://go.dev/doc/install",
  "go-test": "https://go.dev/doc/install",
  "rust-run": "https://www.rust-lang.org/tools/install",
  "rust-test": "https://www.rust-lang.org/tools/install"
};
var BINARIES = {
  "dart-run": "dart",
  "dart-test": "dart",
  "go-run": "go",
  "go-test": "go",
  "rust-run": "cargo",
  "rust-test": "cargo"
};
var TIMEOUTS = {
  "dart-run": 15000,
  "go-run": 15000,
  "rust-run": 90000,
  "dart-test": 60000,
  "go-test": 60000,
  "rust-test": 180000
};
var OUTPUT_CAP = 1e5;
function capOutput(text) {
  return text.length > OUTPUT_CAP ? text.slice(0, OUTPUT_CAP) + `
[truncated at 100 KB]` : text;
}
var activeRuns = 0;
var runWaiters = [];
async function acquireRunSlot() {
  if (activeRuns < 2) {
    activeRuns++;
    return;
  }
  await new Promise((resolve) => runWaiters.push(resolve));
  activeRuns++;
}
function releaseRunSlot() {
  activeRuns--;
  const next = runWaiters.shift();
  if (next)
    next();
}
async function binaryExists(name) {
  return new Promise((resolve) => {
    const p = spawn("which", [name], { stdio: "ignore" });
    p.on("error", () => resolve(false));
    p.on("close", (code) => resolve(code === 0));
  });
}
async function runCmd(argv, cwd, timeoutMs, env) {
  const start = Date.now();
  return new Promise((resolve) => {
    const proc = spawn(argv[0], argv.slice(1), {
      cwd,
      env: env ? { ...process.env, ...env } : process.env
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill("SIGKILL");
    }, timeoutMs);
    proc.stdout.on("data", (d) => stdout += d.toString());
    proc.stderr.on("data", (d) => stderr += d.toString());
    proc.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: 127, stdout: capOutput(stdout), stderr: capOutput(stderr + String(err)), ms: Date.now() - start, timedOut: false });
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 0, stdout: capOutput(stdout), stderr: capOutput(stderr), ms: Date.now() - start, timedOut });
    });
  });
}
async function writeFiles(root, files) {
  const resolvedRoot = resolve(root);
  for (const [rel, content] of Object.entries(files)) {
    const dest = resolve(resolvedRoot, rel);
    if (dest !== resolvedRoot && !dest.startsWith(resolvedRoot + sep)) {
      throw new Error("test file path escapes temp root: " + rel);
    }
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, content);
  }
}
async function rustCacheDir(profile, files) {
  const hash = createHash("sha256");
  hash.update(profile);
  for (const key of Object.keys(files).sort()) {
    hash.update("\x00");
    hash.update(key);
    hash.update("\x00");
    hash.update(files[key]);
  }
  const dir = join(tmpdir(), "stepwise-cargo-cache", hash.digest("hex"));
  await mkdir(dir, { recursive: true });
  return dir;
}
var GO_MOD = `module stepwise-tmp

go 1.25
`;
var CARGO_TOML = `[package]
name = "stepwise-tmp"
version = "0.1.0"
edition = "2021"

[dependencies]
`;
var PUBSPEC = `name: stepwise_tmp
description: temp lesson package
environment:
  sdk: ">=3.0.0 <4.0.0"
dev_dependencies:
  test: any
`;
async function runProfileInner(profile, input) {
  const dir = await mkdtemp(join(tmpdir(), "stepwise-"));
  const timeoutMs = TIMEOUTS[profile];
  try {
    let out;
    if (profile === "go-run") {
      await writeFiles(dir, { "go.mod": GO_MOD, "main.go": input.code });
      out = await runCmd(["go", "run", "."], dir, timeoutMs);
    } else if (profile === "go-test") {
      await writeFiles(dir, { "go.mod": GO_MOD, "main.go": input.code, ...input.testFiles ?? {} });
      out = await runCmd(["go", "test", "./..."], dir, timeoutMs);
      if (out.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      return out.code === 0 ? { kind: "tests-passed", detail: out.stdout, ms: out.ms } : { kind: "tests-failed", detail: out.stdout + out.stderr, ms: out.ms };
    } else if (profile === "rust-run") {
      const files = { "Cargo.toml": CARGO_TOML, "src/main.rs": input.code };
      const cacheDir = await rustCacheDir(profile, files);
      await writeFiles(dir, files);
      out = await runCmd(["cargo", "run", "--quiet"], dir, timeoutMs, { CARGO_TARGET_DIR: cacheDir });
    } else if (profile === "rust-test") {
      const files = { "Cargo.toml": CARGO_TOML, "src/lib.rs": input.code, ...input.testFiles ?? {} };
      const cacheDir = await rustCacheDir(profile, files);
      await writeFiles(dir, files);
      out = await runCmd(["cargo", "test", "--quiet"], dir, timeoutMs, { CARGO_TARGET_DIR: cacheDir });
      if (out.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      return out.code === 0 ? { kind: "tests-passed", detail: out.stdout, ms: out.ms } : { kind: "tests-failed", detail: out.stdout + out.stderr, ms: out.ms };
    } else if (profile === "dart-run") {
      await writeFiles(dir, { "pubspec.yaml": PUBSPEC, "main.dart": input.code });
      out = await runCmd(["dart", "main.dart"], dir, timeoutMs);
    } else {
      await writeFiles(dir, { "pubspec.yaml": PUBSPEC, "main.dart": input.code, ...input.testFiles ?? {} });
      const pub = await runCmd(["dart", "pub", "get"], dir, timeoutMs);
      if (pub.code !== 0) {
        return { kind: "tests-failed", detail: "dart pub get failed: " + pub.stderr, ms: pub.ms };
      }
      out = await runCmd(["dart", "test"], dir, timeoutMs);
      if (out.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      return out.code === 0 ? { kind: "tests-passed", detail: out.stdout, ms: out.ms } : { kind: "tests-failed", detail: out.stdout + out.stderr, ms: out.ms };
    }
    if (out.timedOut)
      return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
    return { kind: "ran", stdout: out.stdout, stderr: out.stderr, ms: out.ms };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
var KNOWN_PROFILES = ["dart-run", "dart-test", "go-run", "go-test", "rust-run", "rust-test"];
function isKnownProfile(name) {
  return KNOWN_PROFILES.includes(name);
}
async function runProfile(profile, input) {
  if (!isKnownProfile(profile)) {
    return { kind: "tool-missing", profile, installUrl: "" };
  }
  if (!await binaryExists(BINARIES[profile])) {
    return { kind: "tool-missing", profile, installUrl: INSTALL_URLS[profile] };
  }
  await acquireRunSlot();
  try {
    return await runProfileInner(profile, input);
  } finally {
    releaseRunSlot();
  }
}
var RUNNER_LANGUAGES = [
  { language: "Dart", bin: "dart", versionArgs: ["--version"], runProfile: "dart-run", installUrl: INSTALL_URLS["dart-run"] },
  { language: "Go", bin: "go", versionArgs: ["version"], runProfile: "go-run", installUrl: INSTALL_URLS["go-run"] },
  { language: "Rust", bin: "cargo", versionArgs: ["--version"], runProfile: "rust-run", installUrl: INSTALL_URLS["rust-run"] }
];

// companion/index.ts
var PROFILES = ["dart-run", "dart-test", "go-run", "go-test", "rust-run", "rust-test"];
var MAX_CODE = 50 * 1024;
var OUTPUT_CAP2 = 1e5;
function configPath() {
  const fromEnv = process.env.STEPWISE_COMPANION_CONFIG;
  if (fromEnv && fromEnv.length > 0)
    return fromEnv;
  return join2(homedir(), ".config", "stepwise", "companion.json");
}
function envPort() {
  const raw = process.env.STEPWISE_COMPANION_PORT;
  if (!raw)
    return;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}
async function loadOrCreateConfig(path) {
  if (existsSync(path)) {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    const config = {
      port: parsed.port ?? 18923,
      token: typeof parsed.token === "string" && parsed.token.length > 0 ? parsed.token : randomBytes(16).toString("hex"),
      allowedOrigins: Array.isArray(parsed.allowedOrigins) ? parsed.allowedOrigins.filter((o) => typeof o === "string") : []
    };
    return { config, created: false };
  }
  const config = {
    port: envPort() ?? 18923,
    token: randomBytes(16).toString("hex"),
    allowedOrigins: []
  };
  await mkdir2(dirname2(path), { recursive: true });
  await writeFile2(path, JSON.stringify(config, null, 2) + `
`);
  return { config, created: true };
}
function capOutput2(text) {
  return text.length > OUTPUT_CAP2 ? text.slice(0, OUTPUT_CAP2) + `
[truncated at 100 KB]` : text;
}
async function binaryExists2(name) {
  const proc = Bun.spawn(["which", name], { stdout: "ignore", stderr: "ignore" });
  return await proc.exited === 0;
}
function folderCheckPlan(profile) {
  if (profile.startsWith("go"))
    return { argv: ["go", "test", "./..."], binary: "go", timeoutMs: 60000 };
  if (profile.startsWith("rust"))
    return { argv: ["cargo", "test", "--quiet"], binary: "cargo", timeoutMs: 180000 };
  if (profile.startsWith("dart"))
    return { argv: ["dart", "test"], binary: "dart", timeoutMs: 60000 };
  return null;
}
function isValidTestFiles(value) {
  if (value === undefined)
    return true;
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return false;
  const entries = Object.entries(value);
  if (entries.length > 10)
    return false;
  return entries.every(([key, val]) => typeof val === "string" && val.length <= MAX_CODE && !key.startsWith("/") && !key.split("/").includes(".."));
}
var configFile = configPath();
var { config, created } = await loadOrCreateConfig(configFile);
var port = envPort() ?? config.port;
var allowedOrigins = config.allowedOrigins;
function originAllowed(origin) {
  return origin === null || allowedOrigins.includes(origin);
}
function jsonResponse(body, status, origin) {
  const headers = { "content-type": "application/json" };
  if (origin && allowedOrigins.includes(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["vary"] = "Origin";
  }
  return new Response(JSON.stringify(body), { status, headers });
}
function originRejected(req) {
  const origin = req.headers.get("origin");
  if (!originAllowed(origin)) {
    return jsonResponse({ error: "origin-not-allowed", message: "Origin " + origin + " is not in allowedOrigins in " + configFile }, 403, null);
  }
  return null;
}
function tokenRejected(req) {
  if (req.headers.get("x-stepwise-token") !== config.token) {
    return jsonResponse({ error: "unauthorized", message: "Missing or wrong x-stepwise-token header." }, 401, req.headers.get("origin"));
  }
  return null;
}
var server = Bun.serve({
  hostname: "127.0.0.1",
  port,
  async fetch(req) {
    const url = new URL(req.url);
    const origin = req.headers.get("origin");
    if (req.method === "OPTIONS") {
      if (!originAllowed(origin)) {
        return jsonResponse({ error: "origin-not-allowed", message: "Origin " + origin + " is not in allowedOrigins in " + configFile }, 403, null);
      }
      const headers = {
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type, x-stepwise-token",
        "access-control-allow-private-network": "true",
        vary: "Origin"
      };
      if (origin && allowedOrigins.includes(origin))
        headers["access-control-allow-origin"] = origin;
      return new Response(null, { status: 204, headers });
    }
    if (url.pathname === "/health" && req.method === "GET") {
      const rejected = originRejected(req);
      if (rejected)
        return rejected;
      return jsonResponse({ ok: true, profiles: PROFILES }, 200, origin);
    }
    if (url.pathname === "/run" && req.method === "POST") {
      const originProblem = originRejected(req);
      if (originProblem)
        return originProblem;
      const tokenProblem = tokenRejected(req);
      if (tokenProblem)
        return tokenProblem;
      let body;
      try {
        body = await req.json();
      } catch {
        return jsonResponse({ error: "invalid-json", message: "Request body must be JSON." }, 400, origin);
      }
      const profile = body.profile;
      const code = body.code;
      if (typeof profile === "string" && profile.length > 0 && !PROFILES.includes(profile)) {
        return jsonResponse({ error: "unknown-profile", message: "No runner profile named " + profile + " in this companion/app yet. The track imports fine; code steps need a runner profile added in src/lib/runner/profiles.ts." }, 400, origin);
      }
      if (typeof profile !== "string" || !PROFILES.includes(profile) || typeof code !== "string" || code.length > MAX_CODE || !isValidTestFiles(body.testFiles)) {
        return jsonResponse({ error: "invalid-request", message: "Body needs {profile, code} with code at most 50 KB and valid testFiles." }, 400, origin);
      }
      const result = await runProfile(profile, { code, testFiles: body.testFiles });
      return jsonResponse(result, 200, origin);
    }
    if (url.pathname === "/folder-check" && req.method === "POST") {
      const originProblem = originRejected(req);
      if (originProblem)
        return originProblem;
      const tokenProblem = tokenRejected(req);
      if (tokenProblem)
        return tokenProblem;
      let body;
      try {
        body = await req.json();
      } catch {
        return jsonResponse({ kind: "error", error: "invalid-json", detail: "Request body must be JSON." }, 400, origin);
      }
      const folder = body.folder;
      const profile = body.profile;
      const plan = typeof profile === "string" ? folderCheckPlan(profile) : null;
      if (typeof folder !== "string" || folder.length === 0 || !plan) {
        return jsonResponse({ kind: "error", error: "invalid-request", detail: "Body needs {folder, profile} with a known profile." }, 400, origin);
      }
      const resolvedFolder = resolve2(folder);
      const info = await stat(resolvedFolder).catch(() => null);
      if (!info || !info.isDirectory()) {
        return jsonResponse({ kind: "error", error: "invalid-folder", detail: "Folder does not exist or is not a directory: " + resolvedFolder }, 400, origin);
      }
      if (!await binaryExists2(plan.binary)) {
        return jsonResponse({ kind: "error", detail: "Tool missing: " + plan.binary + " is not on PATH." }, 200, origin);
      }
      const start = Date.now();
      const proc = Bun.spawn(plan.argv, { cwd: resolvedFolder, stdout: "pipe", stderr: "pipe" });
      const timer = setTimeout(() => proc.kill(), plan.timeoutMs);
      const [exitCode, stdout, stderr] = await Promise.all([
        proc.exited,
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text()
      ]);
      clearTimeout(timer);
      const detail = capOutput2(stdout + stderr);
      if (Date.now() - start >= plan.timeoutMs && exitCode !== 0) {
        return jsonResponse({ kind: "timeout", detail: "Timed out after " + plan.timeoutMs / 1000 + " seconds. " + detail }, 200, origin);
      }
      return jsonResponse({ kind: exitCode === 0 ? "tests-passed" : "tests-failed", detail }, 200, origin);
    }
    if (url.pathname === "/import-curriculum" && req.method === "POST") {
      const originProblem = originRejected(req);
      if (originProblem)
        return originProblem;
      const tokenProblem = tokenRejected(req);
      if (tokenProblem)
        return tokenProblem;
      let body;
      try {
        body = await req.json();
      } catch {
        return jsonResponse({ error: "invalid-json", message: "Request body must be JSON." }, 400, origin);
      }
      if (typeof body.files !== "object" || body.files === null || Array.isArray(body.files)) {
        return jsonResponse({ error: "invalid-request", message: "Body needs {files: Record<string,string>}." }, 400, origin);
      }
      const contentRoot = resolve2(process.env.STEPWISE_CONTENT_ROOT ?? join2(process.cwd(), "content"));
      const pathPattern = /^[a-z0-9][a-z0-9-]*\/(track\.json|README\.md|modules\/[a-z0-9-]+\/(module\.json|lessons\/[a-z0-9-]+\.json))$/;
      const written = [];
      const rejected = [];
      let count = 0;
      for (const [rawPath, value] of Object.entries(body.files)) {
        count++;
        if (count > 200) {
          rejected.push({ path: rawPath, reason: "Batch limit is 200 files; this file was not sent." });
          continue;
        }
        if (typeof value !== "string") {
          rejected.push({ path: rawPath, reason: "File content must be text." });
          continue;
        }
        if (value.length > 100 * 1024) {
          rejected.push({ path: rawPath, reason: "File is over 100 KB." });
          continue;
        }
        const normalized = rawPath.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^content\//, "");
        if (!pathPattern.test(normalized)) {
          rejected.push({ path: rawPath, reason: "Path must look like <track>/track.json, <track>/README.md, <track>/modules/<module>/module.json, or <track>/modules/<module>/lessons/<lesson>.json with lowercase kebab ids. README.md is written to disk and ignored by the app." });
          continue;
        }
        const target = resolve2(contentRoot, normalized);
        if (!target.startsWith(contentRoot + "/")) {
          rejected.push({ path: rawPath, reason: "Path escapes the content folder." });
          continue;
        }
        try {
          await mkdir2(dirname2(target), { recursive: true });
          await writeFile2(target, value, "utf8");
          written.push(normalized);
        } catch (err) {
          rejected.push({ path: rawPath, reason: "Write failed: " + (err instanceof Error ? err.message : String(err)) });
        }
      }
      return jsonResponse({ written, rejected }, 200, origin);
    }
    return jsonResponse({ error: "not-found", message: "Unknown route: " + req.method + " " + url.pathname }, 404, origin);
  }
});
console.log("Stepwise companion listening on http://127.0.0.1:" + server.port);
console.log("Config: " + configFile);
if (created) {
  console.log("First run: pairing token (paste into the player Companion box): " + config.token);
  console.log("To allow a web origin, edit allowedOrigins in the config file, then restart the companion.");
}

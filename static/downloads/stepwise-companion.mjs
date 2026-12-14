// @bun
// companion/index.ts
import { randomBytes, timingSafeEqual } from "crypto";
import { existsSync } from "fs";
import { chmod, mkdir as mkdir2, readFile, realpath as realpath2, stat, writeFile as writeFile2 } from "fs/promises";
import { homedir, networkInterfaces } from "os";
import { dirname as dirname3, join as join2, resolve as resolve2 } from "path";

// src/lib/content/pathSafety.ts
import { lstat, realpath } from "fs/promises";
import { dirname, sep } from "path";
function isInsideRootRealpath(rootReal, candidateReal) {
  return candidateReal === rootReal || candidateReal.startsWith(rootReal + sep);
}
async function isSymlinkFile(path) {
  try {
    return (await lstat(path)).isSymbolicLink();
  } catch {
    return false;
  }
}
async function writeTargetEscapesRoot(rootReal, targetAbs) {
  const parentReal = await realpath(dirname(targetAbs));
  if (!isInsideRootRealpath(rootReal, parentReal))
    return true;
  if (await isSymlinkFile(targetAbs))
    return true;
  try {
    const finalReal = await realpath(targetAbs);
    if (!isInsideRootRealpath(rootReal, finalReal))
      return true;
  } catch {}
  return false;
}

// src/lib/runner/profiles.ts
import { createHash } from "crypto";
import { spawn } from "child_process";
import { mkdtemp, mkdir, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { dirname as dirname2, join, resolve, sep as sep2 } from "path";

// src/lib/runner/entrypoint.ts
function stripEmptyGoMains(code) {
  return code.replace(/func\s+main\s*\(\s*\)\s*\{\s*\}/g, "");
}

// src/lib/runner/profiles.ts
var INSTALL_URLS = {
  "dart-run": "https://dart.dev/get-dart",
  "dart-test": "https://dart.dev/get-dart",
  "go-run": "https://go.dev/doc/install",
  "go-test": "https://go.dev/doc/install",
  "rust-run": "https://www.rust-lang.org/tools/install",
  "rust-test": "https://www.rust-lang.org/tools/install",
  "python-run": "https://www.python.org/downloads/",
  "python-test": "https://www.python.org/downloads/"
};
var BINARIES = {
  "dart-run": "dart",
  "dart-test": "dart",
  "go-run": "go",
  "go-test": "go",
  "rust-run": "cargo",
  "rust-test": "cargo",
  "python-run": "python3",
  "python-test": "python3"
};
var TIMEOUTS = {
  "dart-run": 120000,
  "go-run": 120000,
  "rust-run": 120000,
  "dart-test": 300000,
  "go-test": 300000,
  "rust-test": 300000,
  "python-run": 120000,
  "python-test": 300000
};
var OUTPUT_CAP = 1e5;
function capOutput(text) {
  return text.length > OUTPUT_CAP ? text.slice(0, OUTPUT_CAP) + `
[truncated at 100 KB]` : text;
}
var MAX_ACTIVE_RUNS = 4;
var MAX_RUN_WAITERS = 16;
var RUN_WAITER_TIMEOUT_MS = 60000;
var activeRuns = 0;
var runWaiters = [];
async function acquireRunSlot() {
  if (activeRuns < MAX_ACTIVE_RUNS && runWaiters.length === 0) {
    activeRuns++;
    return true;
  }
  if (runWaiters.length >= MAX_RUN_WAITERS)
    return false;
  return new Promise((resolve) => {
    const waiter = {
      resolve,
      timer: setTimeout(() => {
        if (waiter.settled)
          return;
        waiter.settled = true;
        const idx = runWaiters.indexOf(waiter);
        if (idx >= 0)
          runWaiters.splice(idx, 1);
        resolve(false);
      }, RUN_WAITER_TIMEOUT_MS),
      settled: false
    };
    runWaiters.push(waiter);
  });
}
function releaseRunSlot() {
  while (runWaiters.length > 0) {
    const next = runWaiters.shift();
    if (next.settled)
      continue;
    next.settled = true;
    clearTimeout(next.timer);
    next.resolve(true);
    return;
  }
  activeRuns--;
  if (activeRuns < 0)
    activeRuns = 0;
}
async function binaryExists(name) {
  return new Promise((resolve) => {
    const lookup = process.platform === "win32" ? "where.exe" : "which";
    const p = spawn(lookup, [name], { stdio: "ignore" });
    p.on("error", () => resolve(false));
    p.on("close", (code) => resolve(code === 0));
  });
}
function pythonCandidates(platform) {
  return platform === "win32" ? ["python3", "python", "py"] : ["python3"];
}
var cachedPythonCommand;
async function resolvePythonCommand() {
  if (cachedPythonCommand !== undefined)
    return cachedPythonCommand;
  for (const cmd of pythonCandidates(process.platform)) {
    if (await binaryExists(cmd)) {
      cachedPythonCommand = cmd;
      return cmd;
    }
  }
  cachedPythonCommand = null;
  return null;
}
var STREAM_CAPTURE_CAP = 1e5;
var TOTAL_OUTPUT_CAP = 5 * 1024 * 1024;
function killProcessGroup(proc) {
  if (process.platform === "win32") {
    if (proc.pid !== undefined) {
      try {
        const killer = spawn("taskkill", ["/T", "/F", "/PID", String(proc.pid)], { stdio: "ignore" });
        killer.on("error", () => {
          try {
            proc.kill("SIGKILL");
          } catch {}
        });
      } catch {
        try {
          proc.kill("SIGKILL");
        } catch {}
      }
    } else {
      try {
        proc.kill("SIGKILL");
      } catch {}
    }
    return;
  }
  try {
    if (proc.pid !== undefined)
      process.kill(-proc.pid, "SIGKILL");
  } catch {
    try {
      proc.kill("SIGKILL");
    } catch {}
  }
}
async function removeTempDir(dir) {
  try {
    await rm(dir, { recursive: true, force: true });
  } catch {
    try {
      await rm(dir, { recursive: true, force: true });
    } catch {}
  }
}
async function runCmd(argv, cwd, timeoutMs, env, stdin) {
  const start = Date.now();
  return new Promise((resolve) => {
    const proc = spawn(argv[0], argv.slice(1), {
      cwd,
      env: env ? { ...process.env, ...env } : process.env,
      detached: process.platform !== "win32"
    });
    const stdoutChunks = [];
    const stderrChunks = [];
    let stdoutCaptured = 0;
    let stderrCaptured = 0;
    let totalReceived = 0;
    let overflowKilled = false;
    const onData = (isStdout) => (d) => {
      totalReceived += d.length;
      if (totalReceived > TOTAL_OUTPUT_CAP && !overflowKilled) {
        overflowKilled = true;
        killProcessGroup(proc);
      }
      const captured = isStdout ? stdoutCaptured : stderrCaptured;
      if (captured >= STREAM_CAPTURE_CAP)
        return;
      const keep = d.subarray(0, STREAM_CAPTURE_CAP - captured);
      if (isStdout) {
        stdoutChunks.push(keep);
        stdoutCaptured += keep.length;
      } else {
        stderrChunks.push(keep);
        stderrCaptured += keep.length;
      }
    };
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killProcessGroup(proc);
    }, timeoutMs);
    proc.stdout.on("data", onData(true));
    proc.stderr.on("data", onData(false));
    if (proc.stdin) {
      proc.stdin.on("error", () => {});
      try {
        proc.stdin.end(stdin ?? "");
      } catch {}
    }
    proc.on("error", (err) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(stdoutChunks).toString();
      const stderr = Buffer.concat(stderrChunks).toString();
      resolve({ code: 127, stdout: capOutput(stdout), stderr: capOutput(stderr + String(err)), ms: Date.now() - start, timedOut: false });
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(stdoutChunks).toString();
      const stderr = Buffer.concat(stderrChunks).toString();
      resolve({ code: code === null ? 1 : code, stdout: capOutput(stdout), stderr: capOutput(stderr), ms: Date.now() - start, timedOut });
    });
  });
}
async function writeFiles(root, files) {
  const resolvedRoot = resolve(root);
  for (const [rel, content] of Object.entries(files)) {
    const dest = resolve(resolvedRoot, rel);
    if (dest !== resolvedRoot && !dest.startsWith(resolvedRoot + sep2)) {
      throw new Error("test file path escapes temp root: " + rel);
    }
    await mkdir(dirname2(dest), { recursive: true });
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
async function runProfileInner(profile, input, timeoutOverrideMs) {
  const dir = await mkdtemp(join(tmpdir(), "stepwise-"));
  const timeoutMs = timeoutOverrideMs ?? TIMEOUTS[profile];
  const overlay = input.files ?? {};
  const runArgv = input.argv ?? [];
  try {
    let out;
    if (profile === "go-run") {
      if (input.demoMain !== undefined) {
        const strippedOverlay = {};
        for (const [p, c] of Object.entries(overlay))
          strippedOverlay[p] = stripEmptyGoMains(c);
        await writeFiles(dir, { "go.mod": GO_MOD, "main.go": stripEmptyGoMains(input.code), ...strippedOverlay, "demo_main.go": input.demoMain });
      } else {
        await writeFiles(dir, { "go.mod": GO_MOD, "main.go": input.code, ...overlay });
      }
      out = await runCmd(["go", "run", ".", ...runArgv], dir, timeoutMs, undefined, input.stdin);
    } else if (profile === "go-test") {
      await writeFiles(dir, { "go.mod": GO_MOD, "main.go": input.code, ...overlay, ...input.testFiles ?? {} });
      out = await runCmd(["go", "test", "./..."], dir, timeoutMs);
      if (out.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      return out.code === 0 ? { kind: "tests-passed", detail: out.stdout, ms: out.ms } : { kind: "tests-failed", detail: out.stdout + out.stderr, ms: out.ms };
    } else if (profile === "rust-run") {
      const files = input.demoMain !== undefined ? { "Cargo.toml": CARGO_TOML, "src/lib.rs": input.code, ...overlay, "src/main.rs": input.demoMain } : { "Cargo.toml": CARGO_TOML, "src/main.rs": input.code, ...overlay };
      const cacheDir = await rustCacheDir(profile, files);
      await writeFiles(dir, files);
      out = await runCmd(["cargo", "run", "--quiet", ...runArgv.length > 0 ? ["--", ...runArgv] : []], dir, timeoutMs, { CARGO_TARGET_DIR: cacheDir }, input.stdin);
    } else if (profile === "rust-test") {
      const files = { "Cargo.toml": CARGO_TOML, "src/lib.rs": input.code, ...overlay, ...input.testFiles ?? {} };
      const cacheDir = await rustCacheDir(profile, files);
      await writeFiles(dir, files);
      out = await runCmd(["cargo", "test", "--quiet"], dir, timeoutMs, { CARGO_TARGET_DIR: cacheDir });
      if (out.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      return out.code === 0 ? { kind: "tests-passed", detail: out.stdout, ms: out.ms } : { kind: "tests-failed", detail: out.stdout + out.stderr, ms: out.ms };
    } else if (profile === "dart-run") {
      const dartMain = input.demoMain !== undefined ? (overlay["main.dart"] ?? input.code) + `
` + input.demoMain : input.code;
      await writeFiles(dir, { "pubspec.yaml": PUBSPEC, "main.dart": dartMain, ...overlay, ...input.demoMain !== undefined && overlay["main.dart"] !== undefined ? { "main.dart": dartMain } : {} });
      out = await runCmd(["dart", "main.dart", ...runArgv], dir, timeoutMs, undefined, input.stdin);
    } else if (profile === "python-run") {
      const pyMain = input.demoMain !== undefined ? (overlay["main.py"] ?? input.code) + `
` + input.demoMain : input.code;
      await writeFiles(dir, { "main.py": pyMain, ...overlay, ...input.testFiles ?? {}, ...input.demoMain !== undefined ? { "main.py": pyMain } : {} });
      const pythonCmd = await resolvePythonCommand() ?? "python3";
      out = await runCmd([pythonCmd, "main.py", ...runArgv], dir, timeoutMs, undefined, input.stdin);
    } else if (profile === "python-test") {
      await writeFiles(dir, { "main.py": input.code, ...overlay, ...input.testFiles ?? {} });
      const pythonCmd = await resolvePythonCommand() ?? "python3";
      out = await runCmd([pythonCmd, "-m", "unittest", "discover", "-s", ".", "-p", "test_*.py", "-v"], dir, timeoutMs);
      if (out.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      return out.code === 0 ? { kind: "tests-passed", detail: out.stdout + out.stderr, ms: out.ms } : { kind: "tests-failed", detail: out.stdout + out.stderr, ms: out.ms };
    } else {
      await writeFiles(dir, { "pubspec.yaml": PUBSPEC, "main.dart": input.code, ...overlay, ...input.testFiles ?? {} });
      const dartStart = Date.now();
      const pub = await runCmd(["dart", "pub", "get"], dir, timeoutMs);
      if (pub.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      if (pub.code !== 0) {
        return { kind: "tests-failed", detail: "dart pub get failed: " + pub.stderr, ms: pub.ms };
      }
      const remainingMs = timeoutMs - (Date.now() - dartStart);
      if (remainingMs <= 0)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      out = await runCmd(["dart", "test"], dir, remainingMs);
      if (out.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      return out.code === 0 ? { kind: "tests-passed", detail: out.stdout, ms: out.ms } : { kind: "tests-failed", detail: out.stdout + out.stderr, ms: out.ms };
    }
    if (out.timedOut)
      return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
    return { kind: "ran", stdout: out.stdout, stderr: out.stderr, ms: out.ms };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("test file path escapes temp root")) {
      return { kind: "skipped", reason: "A project file path escapes the temporary run directory." };
    }
    throw err;
  } finally {
    await removeTempDir(dir);
  }
}
var KNOWN_PROFILES = ["dart-run", "dart-test", "go-run", "go-test", "rust-run", "rust-test", "python-run", "python-test"];
function isKnownProfile(name) {
  return KNOWN_PROFILES.includes(name);
}
var MAX_INPUT_BYTES = 8 * 1024 * 1024;
var MAX_PROJECT_FILES = 50;
var MAX_PROJECT_FILE_BYTES = 1024 * 1024;
var MAX_PROJECT_TOTAL_BYTES = 8 * 1024 * 1024;
function isSafeProjectFilePath(path) {
  if (typeof path !== "string" || path.length === 0)
    return false;
  if (path.startsWith("/") || path.startsWith("\\"))
    return false;
  if (/^[a-zA-Z]:/.test(path))
    return false;
  if (path.includes("\x00"))
    return false;
  return !path.split(/[\\/]/).includes("..");
}
function validateProjectFiles(files) {
  if (files === undefined)
    return true;
  if (typeof files !== "object" || files === null || Array.isArray(files))
    return false;
  const entries = Object.entries(files);
  if (entries.length > MAX_PROJECT_FILES)
    return false;
  let total = 0;
  for (const [key, content] of entries) {
    if (!isSafeProjectFilePath(key))
      return false;
    if (typeof content !== "string" || content.length > MAX_PROJECT_FILE_BYTES)
      return false;
    total += key.length + content.length;
    if (total > MAX_PROJECT_TOTAL_BYTES)
      return false;
  }
  return true;
}
async function runProfile(profile, input, options) {
  if (!isKnownProfile(profile)) {
    return { kind: "tool-missing", profile, installUrl: "" };
  }
  let inputBytes = Buffer.byteLength(input.code ?? "", "utf8");
  if (input.testFiles) {
    for (const [name, content] of Object.entries(input.testFiles)) {
      inputBytes += Buffer.byteLength(name, "utf8") + Buffer.byteLength(content ?? "", "utf8");
    }
  }
  if (input.files) {
    for (const [name, content] of Object.entries(input.files)) {
      inputBytes += Buffer.byteLength(name, "utf8") + Buffer.byteLength(content ?? "", "utf8");
    }
  }
  if (input.argv !== undefined && (input.argv.length > 8 || input.argv.some((a) => typeof a !== "string" || a.length > 4096))) {
    return { kind: "skipped", reason: "argv must be at most 8 strings of at most 4096 characters each." };
  }
  if (input.stdin !== undefined && input.stdin.length > 10 * 1024) {
    return { kind: "skipped", reason: "stdin must be at most 10 KB." };
  }
  if (input.demoMain !== undefined) {
    if (typeof input.demoMain !== "string" || input.demoMain.length > 16000) {
      return { kind: "skipped", reason: "demoMain must be a string of at most 16000 characters." };
    }
    if (typeof input.demoMain === "string" && input.demoMain.trim() === "")
      input.demoMain = undefined;
    if (input.demoMain !== undefined) {
      if (input.testFiles && Object.keys(input.testFiles).length > 0) {
        return { kind: "skipped", reason: "demoMain cannot combine with testFiles: a demo run executes the lesson code through its demo main, while testFiles runs the test profiles. Send one or the other." };
      }
      inputBytes += Buffer.byteLength(input.demoMain, "utf8");
    }
  }
  if (input.files !== undefined && !validateProjectFiles(input.files)) {
    return { kind: "skipped", reason: "Project files are invalid: at most 50 files, each at most 1 MB and 8 MB total, with relative paths and no empty keys." };
  }
  if (input.stdin)
    inputBytes += Buffer.byteLength(input.stdin, "utf8");
  if (inputBytes > MAX_INPUT_BYTES) {
    return { kind: "skipped", reason: "Input too large: code plus test files exceed 8 MB." };
  }
  const isPythonProfile = profile === "python-run" || profile === "python-test";
  const binaryPresent = isPythonProfile ? await resolvePythonCommand() !== null : await binaryExists(BINARIES[profile]);
  if (!binaryPresent) {
    return { kind: "tool-missing", profile, installUrl: INSTALL_URLS[profile] };
  }
  const acquired = await acquireRunSlot();
  if (!acquired) {
    return { kind: "skipped", reason: "Runner busy: all run slots are in use and the wait queue is full or timed out. Try again shortly." };
  }
  try {
    return await runProfileInner(profile, input, options?.timeoutMs);
  } finally {
    releaseRunSlot();
  }
}
var RUNNER_LANGUAGES = [
  { language: "Dart", bin: "dart", versionArgs: ["--version"], runProfile: "dart-run", installUrl: INSTALL_URLS["dart-run"] },
  { language: "Go", bin: "go", versionArgs: ["version"], runProfile: "go-run", installUrl: INSTALL_URLS["go-run"] },
  { language: "Rust", bin: "cargo", versionArgs: ["--version"], runProfile: "rust-run", installUrl: INSTALL_URLS["rust-run"] },
  { language: "Python", bin: "python3", versionArgs: ["--version"], runProfile: "python-run", installUrl: INSTALL_URLS["python-run"] }
];

// companion/index.ts
var PROFILES = ["dart-run", "dart-test", "go-run", "go-test", "rust-run", "rust-test", "python-run", "python-test"];
var MAX_CODE = 1024 * 1024;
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
function isValidCompanionHost(value) {
  if (value.length === 0 || value.length > 253)
    return false;
  if (/\s/.test(value))
    return false;
  if (/[:/@?#\\]/.test(value))
    return false;
  const labels = value.split(".");
  for (const label of labels) {
    if (label.length === 0 || label.length > 63)
      return false;
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label))
      return false;
  }
  if (labels.every((label) => /^\d+$/.test(label))) {
    if (labels.length !== 4)
      return false;
    for (const label of labels) {
      const n = Number.parseInt(label, 10);
      if (!Number.isInteger(n) || n < 0 || n > 255)
        return false;
    }
  }
  return true;
}
function companionHost() {
  const raw = process.env.STEPWISE_COMPANION_HOST;
  if (raw === undefined)
    return "127.0.0.1";
  const trimmed = raw.trim();
  if (trimmed.length === 0)
    return "127.0.0.1";
  if (!isValidCompanionHost(trimmed)) {
    console.error('Error: Invalid STEPWISE_COMPANION_HOST "' + raw + '". Set STEPWISE_COMPANION_HOST to 127.0.0.1, 0.0.0.0, or a specific IPv4 address or hostname (no scheme, path, port, spaces, or credentials).');
    process.exit(1);
  }
  return trimmed;
}
function isLoopbackHost(host) {
  const lower = host.toLowerCase();
  return lower === "127.0.0.1" || lower === "localhost" || lower === "::1" || lower === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(lower);
}
var boundHost = companionHost();
async function loadOrCreateConfig(path) {
  if (existsSync(path)) {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    const config = {
      port: parsed.port ?? 18923,
      token: typeof parsed.token === "string" && parsed.token.length > 0 ? parsed.token : randomBytes(16).toString("hex"),
      allowedOrigins: Array.isArray(parsed.allowedOrigins) ? parsed.allowedOrigins.filter((o) => typeof o === "string") : []
    };
    try {
      const st = await stat(path);
      if ((st.mode & 63) !== 0) {
        await chmod(path, 384);
        console.warn("Warning: companion config " + path + " had loose permissions; tightened to 0o600.");
      }
    } catch {}
    return { config, created: false };
  }
  const config = {
    port: envPort() ?? 18923,
    token: randomBytes(16).toString("hex"),
    allowedOrigins: []
  };
  await mkdir2(dirname3(path), { recursive: true, mode: 448 });
  await writeFile2(path, JSON.stringify(config, null, 2) + `
`, { mode: 384 });
  return { config, created: true };
}
function isValidTestFiles(value) {
  if (value === undefined)
    return true;
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return false;
  const entries = Object.entries(value);
  if (entries.length > 50)
    return false;
  return entries.every(([key, val]) => typeof val === "string" && val.length <= MAX_CODE && isSafeProjectFilePath(key));
}
function isValidProjectFiles(value) {
  if (value === undefined)
    return true;
  return validateProjectFiles(value);
}
function isValidArgv(value) {
  if (value === undefined)
    return true;
  return Array.isArray(value) && value.length <= 8 && value.every((a) => typeof a === "string" && a.length <= 4096);
}
function isValidStdin(value) {
  if (value === undefined)
    return true;
  return typeof value === "string" && value.length <= 10 * 1024;
}
function isValidDemoMain(value) {
  if (value === undefined)
    return true;
  return typeof value === "string" && value.length <= 16000;
}
var configFile = configPath();
var { config, created } = await loadOrCreateConfig(configFile);
if (config.token.length < 16) {
  console.warn("Warning: companion token is shorter than 16 characters (" + config.token.length + "). Consider rotating it in " + configFile + ".");
}
var port = envPort() ?? config.port;
var allowedOrigins = config.allowedOrigins;
var contentRoot = resolve2(process.env.STEPWISE_CONTENT_ROOT ?? join2(process.cwd(), "content"));
function isImplicitLoopbackActive() {
  return allowedOrigins.length === 0 && isLoopbackHost(boundHost);
}
function isLoopbackOrigin(origin) {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
  } catch {
    return false;
  }
}
function originAllowed(origin) {
  if (origin === null)
    return true;
  if (allowedOrigins.includes(origin))
    return true;
  return isImplicitLoopbackActive() && isLoopbackOrigin(origin);
}
function jsonResponse(body, status, origin, extraHeaders) {
  const headers = { "content-type": "application/json" };
  if (origin && originAllowed(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["vary"] = "Origin";
  }
  if (extraHeaders)
    Object.assign(headers, extraHeaders);
  return new Response(JSON.stringify(body), { status, headers });
}
function originRejectedBody() {
  return { error: "origin-not-allowed", message: "Origin is not allowed." };
}
function originRejected(req) {
  const origin = req.headers.get("origin");
  if (!originAllowed(origin)) {
    return jsonResponse(originRejectedBody(), 403, null);
  }
  return null;
}
function tokenRejected(req) {
  const provided = req.headers.get("x-stepwise-token") ?? "";
  const a = Buffer.from(provided);
  const b = Buffer.from(config.token);
  const tokenOk = a.length === b.length && timingSafeEqual(a, b);
  if (!tokenOk) {
    return jsonResponse({ error: "unauthorized", message: "Missing or wrong x-stepwise-token header." }, 401, req.headers.get("origin"));
  }
  return null;
}
var server;
try {
  server = Bun.serve({
    hostname: boundHost,
    port,
    async fetch(req) {
      const url = new URL(req.url);
      const origin = req.headers.get("origin");
      if (req.method === "OPTIONS") {
        if (!originAllowed(origin)) {
          return jsonResponse(originRejectedBody(), 403, null);
        }
        const headers = {
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type, x-stepwise-token",
          "access-control-allow-private-network": "true",
          vary: "Origin"
        };
        if (origin && originAllowed(origin))
          headers["access-control-allow-origin"] = origin;
        return new Response(null, { status: 204, headers });
      }
      if (url.pathname === "/health" && req.method === "GET") {
        const rejected = originRejected(req);
        if (rejected)
          return rejected;
        return jsonResponse({ ok: true, profiles: PROFILES, demoMain: true }, 200, origin);
      }
      if (url.pathname === "/pair-verify" && req.method === "POST") {
        const rejected = originRejected(req);
        if (rejected)
          return rejected;
        const tokenProblem = tokenRejected(req);
        if (tokenProblem)
          return tokenProblem;
        return jsonResponse({ ok: true, profiles: PROFILES, demoMain: true }, 200, origin);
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
        if (typeof profile !== "string" || !PROFILES.includes(profile) || typeof code !== "string" || code.length > MAX_CODE || !isValidTestFiles(body.testFiles) || !isValidProjectFiles(body.files) || !isValidArgv(body.argv) || !isValidStdin(body.stdin) || !isValidDemoMain(body.demoMain)) {
          return jsonResponse({ error: "invalid-request", message: "Body needs {profile, code} with code at most 1 MB, valid testFiles, optional files (at most 50 files, each at most 1 MB, 8 MB total, relative paths), argv (at most 8 strings), stdin (at most 10 KB), and optional demoMain (at most 16000 characters, cannot combine with testFiles)." }, 400, origin);
        }
        const result = await runProfile(profile, { code, testFiles: body.testFiles, files: body.files, argv: body.argv, stdin: body.stdin, demoMain: body.demoMain });
        return jsonResponse(result, 200, origin);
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
        const pathPattern = /^[a-z0-9][a-z0-9-]*\/(track\.json|README\.md|modules\/[a-z0-9-]+\/(module\.json|lessons\/[a-z0-9-]+\.json))$/;
        const written = [];
        const rejected = [];
        let count = 0;
        for (const [rawPath, value] of Object.entries(body.files)) {
          count++;
          if (count > 1000) {
            rejected.push({ path: rawPath, reason: "Batch limit is 1000 files; this file was not sent." });
            continue;
          }
          if (typeof value !== "string") {
            rejected.push({ path: rawPath, reason: "File content must be text." });
            continue;
          }
          if (value.length > 1024 * 1024) {
            rejected.push({ path: rawPath, reason: "File is over 1 MB." });
            continue;
          }
          if (!isSafeProjectFilePath(rawPath)) {
            rejected.push({ path: rawPath, reason: "Path must be relative, non-empty, and contain no parent-directory segment on either separator." });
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
            await mkdir2(dirname3(target), { recursive: true });
            const rootReal = await realpath2(contentRoot);
            if (await writeTargetEscapesRoot(rootReal, target)) {
              rejected.push({ path: rawPath, reason: "Path escapes the content folder through a symlink." });
              continue;
            }
            await writeFile2(target, value, "utf8");
            written.push(normalized);
          } catch (err) {
            rejected.push({ path: rawPath, reason: "Write failed: " + (err instanceof Error ? err.message : String(err)) });
          }
        }
        return jsonResponse({ written, rejected, targetDir: contentRoot }, 200, origin);
      }
      return jsonResponse({ error: "not-found", message: "Unknown route: " + req.method + " " + url.pathname }, 404, origin);
    }
  });
} catch (err) {
  const code = err instanceof Error ? err.code : undefined;
  if (code === "EADDRINUSE") {
    console.error("Port " + port + " is already in use. Another Stepwise companion is probably already running on this machine, and you can just use it: open the dashboard and pair.");
    console.error("");
    console.error("To stop the old one instead:");
    console.error("  Linux/macOS:  lsof -ti :" + port + " | xargs kill");
    console.error("  Windows:      netstat -ano | findstr :" + port + "   then   taskkill /PID <pid> /F");
    console.error("");
    console.error("Or run this one on another port:");
    console.error("  Linux/macOS:  STEPWISE_COMPANION_PORT=<port> bun stepwise-companion.mjs");
    console.error("  Windows:      set STEPWISE_COMPANION_PORT=<port> && bun stepwise-companion.mjs");
  } else {
    console.error("The companion could not start: " + (err instanceof Error ? err.message : String(err)));
  }
  process.exit(1);
}
console.log("Stepwise companion listening on http://" + boundHost + ":" + server.port);
if (!isLoopbackHost(boundHost)) {
  console.log("Warning: companion is bound to " + boundHost + ", not loopback only. Anyone on this network with the token can run code here. Use only on a trusted network, and stop the companion (Ctrl+C) when done.");
  const seen = new Set;
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal && !seen.has(entry.address)) {
        seen.add(entry.address);
        console.log("Companion LAN address: http://" + entry.address + ":" + server.port);
      }
    }
  }
}
if (isImplicitLoopbackActive()) {
  console.log("Implicit loopback origins: active. With an empty allowedOrigins on this loopback bind, pages served from localhost, 127.0.0.1, or [::1] on any port are accepted; deployed origins still need an allowedOrigins entry.");
} else {
  console.log("Implicit loopback origins: inactive. Only origins listed in allowedOrigins are accepted.");
}
console.log("Config: " + configFile);
console.log("Content root: " + contentRoot);
console.log("To allow a browser origin, add it to allowedOrigins in " + configFile + ", then restart.");
if (created) {
  console.log("First run: pairing token (paste into the player Companion box): " + config.token);
}

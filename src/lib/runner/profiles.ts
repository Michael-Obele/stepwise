import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { stripEmptyGoMains } from './entrypoint';

export type ProfileName = 'dart-run' | 'dart-test' | 'go-run' | 'go-test' | 'rust-run' | 'rust-test' | 'python-run' | 'python-test';

export type RunResult =
	| { kind: 'ran'; stdout: string; stderr: string; ms: number }
	| { kind: 'tests-passed'; detail: string; ms: number }
	| { kind: 'tests-failed'; detail: string; ms: number }
	| { kind: 'timeout'; limitSeconds: number }
	| { kind: 'tool-missing'; profile: string; installUrl: string }
	| { kind: 'skipped'; reason: string };

const INSTALL_URLS: Record<ProfileName, string> = {
	'dart-run': 'https://dart.dev/get-dart',
	'dart-test': 'https://dart.dev/get-dart',
	'go-run': 'https://go.dev/doc/install',
	'go-test': 'https://go.dev/doc/install',
	'rust-run': 'https://www.rust-lang.org/tools/install',
	'rust-test': 'https://www.rust-lang.org/tools/install',
	'python-run': 'https://www.python.org/downloads/',
	'python-test': 'https://www.python.org/downloads/',
};

const BINARIES: Record<ProfileName, string> = {
	'dart-run': 'dart',
	'dart-test': 'dart',
	'go-run': 'go',
	'go-test': 'go',
	'rust-run': 'cargo',
	'rust-test': 'cargo',
	'python-run': 'python3',
	'python-test': 'python3',
};

const TIMEOUTS: Record<ProfileName, number> = {
	// Machine-safety limits (generous): run profiles 120s, test profiles 300s.
	'dart-run': 120_000,
	'go-run': 120_000,
	'rust-run': 120_000,
	'dart-test': 300_000,
	'go-test': 300_000,
	'rust-test': 300_000,
	'python-run': 120_000,
	'python-test': 300_000,
};

const OUTPUT_CAP = 100_000;
// Version/status probes are quick lookups, not runs: cap each one at 10s.
const VERSION_PROBE_TIMEOUT_MS = 10_000;

function capOutput(text: string): string {
	return text.length > OUTPUT_CAP ? text.slice(0, OUTPUT_CAP) + '\n[truncated at 100 KB]' : text;
}

// Concurrency cap of 4; a fifth run waits here (S10: bounded handoff queue).
const MAX_ACTIVE_RUNS = 4;
const MAX_RUN_WAITERS = 16;
const RUN_WAITER_TIMEOUT_MS = 60_000;
let activeRuns = 0;
interface RunWaiter { resolve: (acquired: boolean) => void; timer: ReturnType<typeof setTimeout>; settled: boolean }
const runWaiters: RunWaiter[] = [];

async function acquireRunSlot(): Promise<boolean> {
	if (activeRuns < MAX_ACTIVE_RUNS && runWaiters.length === 0) {
		activeRuns++;
		return true;
	}
	if (runWaiters.length >= MAX_RUN_WAITERS) return false;
	return new Promise<boolean>((resolve) => {
		const waiter: RunWaiter = {
			resolve,
			timer: setTimeout(() => {
				if (waiter.settled) return;
				waiter.settled = true;
				const idx = runWaiters.indexOf(waiter);
				if (idx >= 0) runWaiters.splice(idx, 1);
				resolve(false);
			}, RUN_WAITER_TIMEOUT_MS),
			settled: false,
		};
		runWaiters.push(waiter);
	});
}

function releaseRunSlot(): void {
	// S10 increment-before-wake handoff: transfer the slot directly to the
	// next waiter without a decrement gap a new arrival could jump into.
	while (runWaiters.length > 0) {
		const next = runWaiters.shift() as RunWaiter;
		if (next.settled) continue;
		next.settled = true;
		clearTimeout(next.timer);
		next.resolve(true);
		return;
	}
	activeRuns--;
	if (activeRuns < 0) activeRuns = 0;
}

async function binaryExists(name: string): Promise<boolean> {
	return new Promise((resolve) => {
		const lookup = process.platform === 'win32' ? 'where.exe' : 'which';
		const p = spawn(lookup, [name], { stdio: 'ignore' });
		p.on('error', () => resolve(false));
		p.on('close', (code) => resolve(code === 0));
	});
}

function pythonCandidates(platform: string): string[] {
	return platform === 'win32' ? ['python3', 'python', 'py'] : ['python3'];
}

export function pickPythonCommand(exists: (cmd: string) => boolean, platform: string): string | null {
	for (const cmd of pythonCandidates(platform)) {
		if (exists(cmd)) return cmd;
	}
	return null;
}

let cachedPythonCommand: string | null | undefined;

async function resolvePythonCommand(): Promise<string | null> {
	if (cachedPythonCommand !== undefined) return cachedPythonCommand;
	for (const cmd of pythonCandidates(process.platform)) {
		if (await binaryExists(cmd)) {
			cachedPythonCommand = cmd;
			return cmd;
		}
	}
	cachedPythonCommand = null;
	return null;
}

type CmdOut = { code: number; stdout: string; stderr: string; ms: number; timedOut: boolean };

const STREAM_CAPTURE_CAP = 100_000;
const TOTAL_OUTPUT_CAP = 5 * 1024 * 1024;

function killProcessGroup(proc: ReturnType<typeof spawn>): void {
	// S8: prefer killing the whole detached process group so grandchildren
	// (for example go run children and test runners) cannot outlive the timeout.
	// F5: Windows has no process-group kill here (the child is not detached),
	// so taskkill /T /F /PID <pid> terminates the whole tree. Argv array, no
	// shell. Unverifiable on a Linux host; the non-Windows path is unchanged.
	if (process.platform === 'win32') {
		if (proc.pid !== undefined) {
			try {
				const killer = spawn('taskkill', ['/T', '/F', '/PID', String(proc.pid)], { stdio: 'ignore' });
				killer.on('error', () => { try { proc.kill('SIGKILL'); } catch { /* already gone */ } });
			} catch {
				try { proc.kill('SIGKILL'); } catch { /* already gone */ }
			}
		} else {
			try { proc.kill('SIGKILL'); } catch { /* already gone */ }
		}
		return;
	}
	try {
		if (proc.pid !== undefined) process.kill(-proc.pid, 'SIGKILL');
	} catch {
		try { proc.kill('SIGKILL'); } catch { /* already gone */ }
	}
}

// F5: temp-dir cleanup must never mask the run result. On Windows a killed
// child's files can still be locked for a moment, so one immediate retry;
// a second failure is swallowed (the OS reclaims tmpdirs eventually).
async function removeTempDir(dir: string): Promise<void> {
	try {
		await rm(dir, { recursive: true, force: true });
	} catch {
		try {
			await rm(dir, { recursive: true, force: true });
		} catch { /* swallow: cleanup failure must not replace the run result */ }
	}
}

async function runCmd(
	argv: string[],
	cwd: string,
	timeoutMs: number,
	env?: Record<string, string>,
	stdin?: string,
): Promise<CmdOut> {
	const start = Date.now();
	return new Promise((resolve) => {
		const proc = spawn(argv[0], argv.slice(1), {
			cwd,
			env: env ? { ...process.env, ...env } : process.env,
			detached: process.platform !== 'win32',
		});
		const stdoutChunks: Buffer[] = [];
		const stderrChunks: Buffer[] = [];
		let stdoutCaptured = 0;
		let stderrCaptured = 0;
		let totalReceived = 0;
		let overflowKilled = false;
		const onData = (isStdout: boolean) => (d: Buffer) => {
			totalReceived += d.length;
			if (totalReceived > TOTAL_OUTPUT_CAP && !overflowKilled) {
				overflowKilled = true;
				killProcessGroup(proc);
			}
			const captured = isStdout ? stdoutCaptured : stderrCaptured;
			if (captured >= STREAM_CAPTURE_CAP) return;
			const keep = d.subarray(0, STREAM_CAPTURE_CAP - captured);
			if (isStdout) { stdoutChunks.push(keep); stdoutCaptured += keep.length; }
			else { stderrChunks.push(keep); stderrCaptured += keep.length; }
		};
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			killProcessGroup(proc);
		}, timeoutMs);
		proc.stdout.on('data', onData(true));
		proc.stderr.on('data', onData(false));
		// Feed stdin when given, then close it in all cases so a program reading
		// stdin sees EOF instead of hanging on an open pipe.
		if (proc.stdin) {
			proc.stdin.on('error', () => { /* child may exit before reading all input */ });
			try { proc.stdin.end(stdin ?? ''); } catch { /* already gone */ }
		}
		proc.on('error', (err) => {
			clearTimeout(timer);
			const stdout = Buffer.concat(stdoutChunks).toString();
			const stderr = Buffer.concat(stderrChunks).toString();
			resolve({ code: 127, stdout: capOutput(stdout), stderr: capOutput(stderr + String(err)), ms: Date.now() - start, timedOut: false });
		});
		proc.on('close', (code) => {
			clearTimeout(timer);
			const stdout = Buffer.concat(stdoutChunks).toString();
			const stderr = Buffer.concat(stderrChunks).toString();
			resolve({ code: code === null ? 1 : code, stdout: capOutput(stdout), stderr: capOutput(stderr), ms: Date.now() - start, timedOut });
		});
	});
}

async function writeFiles(root: string, files: Record<string, string>): Promise<void> {
	const resolvedRoot = resolve(root);
	for (const [rel, content] of Object.entries(files)) {
		const dest = resolve(resolvedRoot, rel);
		if (dest !== resolvedRoot && !dest.startsWith(resolvedRoot + sep)) {
			throw new Error('test file path escapes temp root: ' + rel);
		}
		await mkdir(dirname(dest), { recursive: true });
		await writeFile(dest, content);
	}
}

// Content-hash build cache for Rust (R2 mitigation): repeat runs with identical
// inputs reuse CARGO_TARGET_DIR under os.tmpdir()/stepwise-cargo-cache/<hash>/.
async function rustCacheDir(profile: ProfileName, files: Record<string, string>): Promise<string> {
	const hash = createHash('sha256');
	hash.update(profile);
	for (const key of Object.keys(files).sort()) {
		hash.update('\0');
		hash.update(key);
		hash.update('\0');
		hash.update(files[key]);
	}
	const dir = join(tmpdir(), 'stepwise-cargo-cache', hash.digest('hex'));
	await mkdir(dir, { recursive: true });
	return dir;
}

const GO_MOD = 'module stepwise-tmp\n\ngo 1.25\n';
const CARGO_TOML =
	'[package]\nname = "stepwise-tmp"\nversion = "0.1.0"\nedition = "2021"\n\n[dependencies]\n';
const PUBSPEC =
	'name: stepwise_tmp\ndescription: temp lesson package\nenvironment:\n  sdk: ">=3.0.0 <4.0.0"\ndev_dependencies:\n  test: any\n';

export interface RunProfileInput {
	code: string;
	testFiles?: Record<string, string>;
	// Multi-file learner overlay (project-scale lessons): written into the temp
	// root after the profile skeleton files and before testFiles, so overlay
	// files win over the skeleton (for example main.go) and test files win last.
	// Paths pass the same writeFiles root guard as test files.
	files?: Record<string, string>;
	// Run-step inputs (only the *-run profiles use them; test runs ignore them).
	argv?: string[];
	stdin?: string;
	// Demo main for library-style edit steps with no entrypoint: a full
	// runnable entrypoint snippet (see content schema demo.main). Applied by
	// the *-run branches only; combining it with testFiles is skipped.
	demoMain?: string;
}

async function runProfileInner(
	profile: ProfileName,
	input: RunProfileInput,
	timeoutOverrideMs?: number,
): Promise<RunResult> {
	const dir = await mkdtemp(join(tmpdir(), 'stepwise-'));
	const timeoutMs = timeoutOverrideMs ?? TIMEOUTS[profile];
	const overlay = input.files ?? {};
	const runArgv = input.argv ?? [];
	try {
		let out: CmdOut;
		if (profile === 'go-run') {
			if (input.demoMain !== undefined) {
				// Demo main is an extra package-main file. Empty main stubs in the
				// code/overlay (package-main lessons ship one so go test compiles)
				// are stripped so they do not collide; a real func main in the
				// overlay still collides and the compile error surfaces naturally.
				const strippedOverlay: Record<string, string> = {};
				for (const [p, c] of Object.entries(overlay)) strippedOverlay[p] = stripEmptyGoMains(c);
				await writeFiles(dir, { 'go.mod': GO_MOD, 'main.go': stripEmptyGoMains(input.code), ...strippedOverlay, 'demo_main.go': input.demoMain });
			} else {
				await writeFiles(dir, { 'go.mod': GO_MOD, 'main.go': input.code, ...overlay });
			}
			out = await runCmd(['go', 'run', '.', ...runArgv], dir, timeoutMs, undefined, input.stdin);
		} else if (profile === 'go-test') {
			await writeFiles(dir, { 'go.mod': GO_MOD, 'main.go': input.code, ...overlay, ...(input.testFiles ?? {}) });
			out = await runCmd(['go', 'test', './...'], dir, timeoutMs);
			if (out.timedOut) return { kind: 'timeout', limitSeconds: timeoutMs / 1000 };
			return out.code === 0
				? { kind: 'tests-passed', detail: out.stdout, ms: out.ms }
				: { kind: 'tests-failed', detail: out.stdout + out.stderr, ms: out.ms };
		} else if (profile === 'rust-run') {
			// With a demo main, the lesson code becomes the lib crate (exactly as
			// rust-test lays it out) and the demo becomes src/main.rs, written
			// last so it wins over any overlay main.rs.
			const files = input.demoMain !== undefined
				? { 'Cargo.toml': CARGO_TOML, 'src/lib.rs': input.code, ...overlay, 'src/main.rs': input.demoMain }
				: { 'Cargo.toml': CARGO_TOML, 'src/main.rs': input.code, ...overlay };
			const cacheDir = await rustCacheDir(profile, files);
			await writeFiles(dir, files);
			out = await runCmd(['cargo', 'run', '--quiet', ...(runArgv.length > 0 ? ['--', ...runArgv] : [])], dir, timeoutMs, { CARGO_TARGET_DIR: cacheDir }, input.stdin);
		} else if (profile === 'rust-test') {
			const files = { 'Cargo.toml': CARGO_TOML, 'src/lib.rs': input.code, ...overlay, ...(input.testFiles ?? {}) };
			const cacheDir = await rustCacheDir(profile, files);
			await writeFiles(dir, files);
			out = await runCmd(['cargo', 'test', '--quiet'], dir, timeoutMs, { CARGO_TARGET_DIR: cacheDir });
			if (out.timedOut) return { kind: 'timeout', limitSeconds: timeoutMs / 1000 };
			return out.code === 0
				? { kind: 'tests-passed', detail: out.stdout, ms: out.ms }
				: { kind: 'tests-failed', detail: out.stdout + out.stderr, ms: out.ms };
		} else if (profile === 'dart-run') {
			const dartMain = input.demoMain !== undefined ? (overlay['main.dart'] ?? input.code) + '\n' + input.demoMain : input.code;
			await writeFiles(dir, { 'pubspec.yaml': PUBSPEC, 'main.dart': dartMain, ...overlay, ...(input.demoMain !== undefined && overlay['main.dart'] !== undefined ? { 'main.dart': dartMain } : {}) });
			out = await runCmd(['dart', 'main.dart', ...runArgv], dir, timeoutMs, undefined, input.stdin);
		} else if (profile === 'python-run') {
			const pyMain = input.demoMain !== undefined ? (overlay['main.py'] ?? input.code) + '\n' + input.demoMain : input.code;
			await writeFiles(dir, { 'main.py': pyMain, ...overlay, ...(input.testFiles ?? {}), ...(input.demoMain !== undefined ? { 'main.py': pyMain } : {}) });
			const pythonCmd = (await resolvePythonCommand()) ?? 'python3';
			out = await runCmd([pythonCmd, 'main.py', ...runArgv], dir, timeoutMs, undefined, input.stdin);
		} else if (profile === 'python-test') {
			await writeFiles(dir, { 'main.py': input.code, ...overlay, ...(input.testFiles ?? {}) });
			const pythonCmd = (await resolvePythonCommand()) ?? 'python3';
			out = await runCmd([pythonCmd, '-m', 'unittest', 'discover', '-s', '.', '-p', 'test_*.py', '-v'], dir, timeoutMs);
			if (out.timedOut) return { kind: 'timeout', limitSeconds: timeoutMs / 1000 };
			return out.code === 0
				? { kind: 'tests-passed', detail: out.stdout + out.stderr, ms: out.ms }
				: { kind: 'tests-failed', detail: out.stdout + out.stderr, ms: out.ms };
		} else {
			await writeFiles(dir, { 'pubspec.yaml': PUBSPEC, 'main.dart': input.code, ...overlay, ...(input.testFiles ?? {}) });
			const dartStart = Date.now();
			const pub = await runCmd(['dart', 'pub', 'get'], dir, timeoutMs);
			if (pub.timedOut) return { kind: 'timeout', limitSeconds: timeoutMs / 1000 };
			if (pub.code !== 0) {
				return { kind: 'tests-failed', detail: 'dart pub get failed: ' + pub.stderr, ms: pub.ms };
			}
			// One budget split across pub get + dart test: the second command gets
			// only what remains of the profile timeout.
			const remainingMs = timeoutMs - (Date.now() - dartStart);
			if (remainingMs <= 0) return { kind: 'timeout', limitSeconds: timeoutMs / 1000 };
			out = await runCmd(['dart', 'test'], dir, remainingMs);
			if (out.timedOut) return { kind: 'timeout', limitSeconds: timeoutMs / 1000 };
			return out.code === 0
				? { kind: 'tests-passed', detail: out.stdout, ms: out.ms }
				: { kind: 'tests-failed', detail: out.stdout + out.stderr, ms: out.ms };
		}
		if (out.timedOut) return { kind: 'timeout', limitSeconds: timeoutMs / 1000 };
		return { kind: 'ran', stdout: out.stdout, stderr: out.stderr, ms: out.ms };
	} catch (err) {
		// Backstop: a file path that escapes the temp root is a skipped result,
		// not an exception out of the runner. The finally below still cleans up.
		if (err instanceof Error && err.message.startsWith('test file path escapes temp root')) {
			return { kind: 'skipped', reason: 'A project file path escapes the temporary run directory.' };
		}
		throw err;
	} finally {
		await removeTempDir(dir);
	}
}

export const KNOWN_PROFILES: ProfileName[] = ['dart-run', 'dart-test', 'go-run', 'go-test', 'rust-run', 'rust-test', 'python-run', 'python-test'];

export function isKnownProfile(name: string): name is ProfileName {
	return (KNOWN_PROFILES as string[]).includes(name);
}

export const MAX_INPUT_BYTES = 8 * 1024 * 1024;
export const MAX_PROJECT_FILES = 50;
export const MAX_PROJECT_FILE_BYTES = 1024 * 1024;
export const MAX_PROJECT_TOTAL_BYTES = 8 * 1024 * 1024;

/** True when a project-file path is safe to write under a temp/content root. */
export function isSafeProjectFilePath(path: string): boolean {
	if (typeof path !== 'string' || path.length === 0) return false;
	if (path.startsWith('/') || path.startsWith('\\')) return false;
	if (/^[a-zA-Z]:/.test(path)) return false; // absolute/drive pattern such as C: or C:\\x
	if (path.includes('\0')) return false;
	return !path.split(/[\\/]/).includes('..');
}

/**
 * Shared transport validation for project files (learner overlay records):
 * count <= 50, per file <= 1 MB, total <= 8 MB (the runProfile backstop),
 * no empty keys, no absolute/drive paths, no '..' on either separator.
 * Runtime-checks values even though the static type says string.
 */
export function validateProjectFiles(files: Record<string, string> | undefined): boolean {
	if (files === undefined) return true;
	if (typeof files !== 'object' || files === null || Array.isArray(files)) return false;
	const entries = Object.entries(files);
	if (entries.length > MAX_PROJECT_FILES) return false;
	let total = 0;
	for (const [key, content] of entries) {
		if (!isSafeProjectFilePath(key)) return false;
		if (typeof content !== 'string' || content.length > MAX_PROJECT_FILE_BYTES) return false;
		total += key.length + content.length;
		if (total > MAX_PROJECT_TOTAL_BYTES) return false;
	}
	return true;
}

export async function runProfile(
	profile: string,
	input: RunProfileInput,
	options?: { timeoutMs?: number },
): Promise<RunResult> {
	if (!isKnownProfile(profile)) {
		return { kind: 'tool-missing', profile, installUrl: '' };
	}
	// S7: total input cap, checked before any temp writes.
	let inputBytes = Buffer.byteLength(input.code ?? '', 'utf8');
	if (input.testFiles) {
		for (const [name, content] of Object.entries(input.testFiles)) {
			inputBytes += Buffer.byteLength(name, 'utf8') + Buffer.byteLength(content ?? '', 'utf8');
		}
	}
	if (input.files) {
		for (const [name, content] of Object.entries(input.files)) {
			inputBytes += Buffer.byteLength(name, 'utf8') + Buffer.byteLength(content ?? '', 'utf8');
		}
	}
	if (input.argv !== undefined && (input.argv.length > 8 || input.argv.some((a) => typeof a !== 'string' || a.length > 4096))) {
		return { kind: 'skipped', reason: 'argv must be at most 8 strings of at most 4096 characters each.' };
	}
	if (input.stdin !== undefined && input.stdin.length > 10 * 1024) {
		return { kind: 'skipped', reason: 'stdin must be at most 10 KB.' };
	}
	// Demo-main guards run before any toolchain/binary check so a bad
	// combination is reported cheaply. An empty testFiles record (the remote
	// form always sends one) does not count as combining.
	if (input.demoMain !== undefined) {
		if (typeof input.demoMain !== 'string' || input.demoMain.length > 16000) {
			return { kind: 'skipped', reason: 'demoMain must be a string of at most 16000 characters.' };
		}
		// Empty/whitespace demoMain (remote form sends JSON.stringify('') for
		// non-demo steps) is absent: skip combine-conflict and length accounting
		// for empty, and clear it so *-run branches do not treat it as real.
		if (typeof input.demoMain === 'string' && input.demoMain.trim() === '') input.demoMain = undefined;
		if (input.demoMain !== undefined) {
			if (input.testFiles && Object.keys(input.testFiles).length > 0) {
				return { kind: 'skipped', reason: 'demoMain cannot combine with testFiles: a demo run executes the lesson code through its demo main, while testFiles runs the test profiles. Send one or the other.' };
			}
			inputBytes += Buffer.byteLength(input.demoMain, 'utf8');
		}
	}
	if (input.files !== undefined && !validateProjectFiles(input.files)) {
		return { kind: 'skipped', reason: 'Project files are invalid: at most 50 files, each at most 1 MB and 8 MB total, with relative paths and no empty keys.' };
	}
	if (input.stdin) inputBytes += Buffer.byteLength(input.stdin, 'utf8');
	if (inputBytes > MAX_INPUT_BYTES) {
		return { kind: 'skipped', reason: 'Input too large: code plus test files exceed 8 MB.' };
	}
	const isPythonProfile = profile === 'python-run' || profile === 'python-test';
	const binaryPresent = isPythonProfile ? (await resolvePythonCommand()) !== null : await binaryExists(BINARIES[profile]);
	if (!binaryPresent) {
		return { kind: 'tool-missing', profile, installUrl: INSTALL_URLS[profile] };
	}
	const acquired = await acquireRunSlot();
	if (!acquired) {
		return { kind: 'skipped', reason: 'Runner busy: all run slots are in use and the wait queue is full or timed out. Try again shortly.' };
	}
	try {
		return await runProfileInner(profile, input, options?.timeoutMs);
	} finally {
		releaseRunSlot();
	}
}

export interface RunnerStatusEntry {
	language: string;
	bin: string;
	present: boolean;
	version?: string;
	installUrl: string;
}

const RUNNER_LANGUAGES: Array<{
	language: string;
	bin: string;
	versionArgs: string[];
	runProfile: ProfileName;
	installUrl: string;
}> = [
	{ language: 'Dart', bin: 'dart', versionArgs: ['--version'], runProfile: 'dart-run', installUrl: INSTALL_URLS['dart-run'] },
	// `go --version` is not a go flag; the version subcommand is `go version`.
	{ language: 'Go', bin: 'go', versionArgs: ['version'], runProfile: 'go-run', installUrl: INSTALL_URLS['go-run'] },
	{ language: 'Rust', bin: 'cargo', versionArgs: ['--version'], runProfile: 'rust-run', installUrl: INSTALL_URLS['rust-run'] },
	{ language: 'Python', bin: 'python3', versionArgs: ['--version'], runProfile: 'python-run', installUrl: INSTALL_URLS['python-run'] },
];

export async function statusProfiles(): Promise<RunnerStatusEntry[]> {
	const out: RunnerStatusEntry[] = [];
	for (const lang of RUNNER_LANGUAGES) {
		const bin = lang.language === 'Python' ? ((await resolvePythonCommand()) ?? lang.bin) : lang.bin;
		const present = await binaryExists(bin);
		if (!present) {
			out.push({ language: lang.language, bin, present: false, installUrl: lang.installUrl });
			continue;
		}
		const res = await runCmd([bin, ...lang.versionArgs], process.cwd(), VERSION_PROBE_TIMEOUT_MS);
		const text = (res.stdout.trim() || res.stderr.trim()).split('\n')[0]?.trim();
		out.push({
			language: lang.language,
			bin,
			present: true,
			...(text ? { version: text } : {}),
			installUrl: lang.installUrl,
		});
	}
	return out;
}

export function profileForRun(trackProfile: string): ProfileName | null {
	return isKnownProfile(trackProfile) && trackProfile.endsWith('-run') ? trackProfile : null;
}

export function profileForTest(trackProfile: string): ProfileName | null {
	if (trackProfile === 'dart-run') return 'dart-test';
	if (trackProfile === 'go-run') return 'go-test';
	if (trackProfile === 'rust-run') return 'rust-test';
	if (trackProfile === 'python-run') return 'python-test';
	return null;
}

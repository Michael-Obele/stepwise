import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';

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

function capOutput(text: string): string {
	return text.length > OUTPUT_CAP ? text.slice(0, OUTPUT_CAP) + '\n[truncated at 100 KB]' : text;
}

// Concurrency cap of 4; a fifth run waits here.
let activeRuns = 0;
const runWaiters: Array<() => void> = [];

async function acquireRunSlot(): Promise<void> {
	if (activeRuns < 4) {
		activeRuns++;
		return;
	}
	await new Promise<void>((resolve) => runWaiters.push(resolve));
	activeRuns++;
}

function releaseRunSlot(): void {
	activeRuns--;
	const next = runWaiters.shift();
	if (next) next();
}

async function binaryExists(name: string): Promise<boolean> {
	return new Promise((resolve) => {
		const p = spawn('which', [name], { stdio: 'ignore' });
		p.on('error', () => resolve(false));
		p.on('close', (code) => resolve(code === 0));
	});
}

type CmdOut = { code: number; stdout: string; stderr: string; ms: number; timedOut: boolean };

async function runCmd(
	argv: string[],
	cwd: string,
	timeoutMs: number,
	env?: Record<string, string>,
): Promise<CmdOut> {
	const start = Date.now();
	return new Promise((resolve) => {
		const proc = spawn(argv[0], argv.slice(1), {
			cwd,
			env: env ? { ...process.env, ...env } : process.env,
		});
		let stdout = '';
		let stderr = '';
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			proc.kill('SIGKILL');
		}, timeoutMs);
		proc.stdout.on('data', (d) => (stdout += d.toString()));
		proc.stderr.on('data', (d) => (stderr += d.toString()));
		proc.on('error', (err) => {
			clearTimeout(timer);
			resolve({ code: 127, stdout: capOutput(stdout), stderr: capOutput(stderr + String(err)), ms: Date.now() - start, timedOut: false });
		});
		proc.on('close', (code) => {
			clearTimeout(timer);
			resolve({ code: code ?? 0, stdout: capOutput(stdout), stderr: capOutput(stderr), ms: Date.now() - start, timedOut });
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

async function runProfileInner(
	profile: ProfileName,
	input: { code: string; testFiles?: Record<string, string> },
): Promise<RunResult> {
	const dir = await mkdtemp(join(tmpdir(), 'stepwise-'));
	const timeoutMs = TIMEOUTS[profile];
	try {
		let out: CmdOut;
		if (profile === 'go-run') {
			await writeFiles(dir, { 'go.mod': GO_MOD, 'main.go': input.code });
			out = await runCmd(['go', 'run', '.'], dir, timeoutMs);
		} else if (profile === 'go-test') {
			await writeFiles(dir, { 'go.mod': GO_MOD, 'main.go': input.code, ...(input.testFiles ?? {}) });
			out = await runCmd(['go', 'test', './...'], dir, timeoutMs);
			if (out.timedOut) return { kind: 'timeout', limitSeconds: timeoutMs / 1000 };
			return out.code === 0
				? { kind: 'tests-passed', detail: out.stdout, ms: out.ms }
				: { kind: 'tests-failed', detail: out.stdout + out.stderr, ms: out.ms };
		} else if (profile === 'rust-run') {
			const files = { 'Cargo.toml': CARGO_TOML, 'src/main.rs': input.code };
			const cacheDir = await rustCacheDir(profile, files);
			await writeFiles(dir, files);
			out = await runCmd(['cargo', 'run', '--quiet'], dir, timeoutMs, { CARGO_TARGET_DIR: cacheDir });
		} else if (profile === 'rust-test') {
			const files = { 'Cargo.toml': CARGO_TOML, 'src/lib.rs': input.code, ...(input.testFiles ?? {}) };
			const cacheDir = await rustCacheDir(profile, files);
			await writeFiles(dir, files);
			out = await runCmd(['cargo', 'test', '--quiet'], dir, timeoutMs, { CARGO_TARGET_DIR: cacheDir });
			if (out.timedOut) return { kind: 'timeout', limitSeconds: timeoutMs / 1000 };
			return out.code === 0
				? { kind: 'tests-passed', detail: out.stdout, ms: out.ms }
				: { kind: 'tests-failed', detail: out.stdout + out.stderr, ms: out.ms };
		} else if (profile === 'dart-run') {
			await writeFiles(dir, { 'pubspec.yaml': PUBSPEC, 'main.dart': input.code });
			out = await runCmd(['dart', 'main.dart'], dir, timeoutMs);
		} else if (profile === 'python-run') {
			await writeFiles(dir, { 'main.py': input.code, ...(input.testFiles ?? {}) });
			out = await runCmd(['python3', 'main.py'], dir, timeoutMs);
		} else if (profile === 'python-test') {
			await writeFiles(dir, { 'main.py': input.code, ...(input.testFiles ?? {}) });
			out = await runCmd(['python3', '-m', 'unittest', 'discover', '-s', '.', '-p', 'test_*.py', '-v'], dir, timeoutMs);
			if (out.timedOut) return { kind: 'timeout', limitSeconds: timeoutMs / 1000 };
			return out.code === 0
				? { kind: 'tests-passed', detail: out.stdout + out.stderr, ms: out.ms }
				: { kind: 'tests-failed', detail: out.stdout + out.stderr, ms: out.ms };
		} else {
			await writeFiles(dir, { 'pubspec.yaml': PUBSPEC, 'main.dart': input.code, ...(input.testFiles ?? {}) });
			const pub = await runCmd(['dart', 'pub', 'get'], dir, timeoutMs);
			if (pub.code !== 0) {
				return { kind: 'tests-failed', detail: 'dart pub get failed: ' + pub.stderr, ms: pub.ms };
			}
			out = await runCmd(['dart', 'test'], dir, timeoutMs);
			if (out.timedOut) return { kind: 'timeout', limitSeconds: timeoutMs / 1000 };
			return out.code === 0
				? { kind: 'tests-passed', detail: out.stdout, ms: out.ms }
				: { kind: 'tests-failed', detail: out.stdout + out.stderr, ms: out.ms };
		}
		if (out.timedOut) return { kind: 'timeout', limitSeconds: timeoutMs / 1000 };
		return { kind: 'ran', stdout: out.stdout, stderr: out.stderr, ms: out.ms };
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

export const KNOWN_PROFILES: ProfileName[] = ['dart-run', 'dart-test', 'go-run', 'go-test', 'rust-run', 'rust-test', 'python-run', 'python-test'];

export function isKnownProfile(name: string): name is ProfileName {
	return (KNOWN_PROFILES as string[]).includes(name);
}

export async function runProfile(
	profile: string,
	input: { code: string; testFiles?: Record<string, string> },
): Promise<RunResult> {
	if (!isKnownProfile(profile)) {
		return { kind: 'tool-missing', profile, installUrl: '' };
	}
	if (!(await binaryExists(BINARIES[profile]))) {
		return { kind: 'tool-missing', profile, installUrl: INSTALL_URLS[profile] };
	}
	await acquireRunSlot();
	try {
		return await runProfileInner(profile, input);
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
		const present = await binaryExists(lang.bin);
		if (!present) {
			out.push({ language: lang.language, bin: lang.bin, present: false, installUrl: lang.installUrl });
			continue;
		}
		const res = await runCmd([lang.bin, ...lang.versionArgs], process.cwd(), TIMEOUTS[lang.runProfile]);
		const text = (res.stdout.trim() || res.stderr.trim()).split('\n')[0]?.trim();
		out.push({
			language: lang.language,
			bin: lang.bin,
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

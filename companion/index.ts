import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { isSafeProjectFilePath, runProfile, validateProjectFiles } from '../src/lib/runner/profiles';
import type { ProfileName } from '../src/lib/runner/profiles';

type CompanionConfig = { port: number; token: string; allowedOrigins: string[] };

const PROFILES: ProfileName[] = ['dart-run', 'dart-test', 'go-run', 'go-test', 'rust-run', 'rust-test', 'python-run', 'python-test'];
const MAX_CODE = 1024 * 1024;
const OUTPUT_CAP = 100_000;

function configPath(): string {
	const fromEnv = process.env.STEPWISE_COMPANION_CONFIG;
	if (fromEnv && fromEnv.length > 0) return fromEnv;
	return join(homedir(), '.config', 'stepwise', 'companion.json');
}

function envPort(): number | undefined {
	const raw = process.env.STEPWISE_COMPANION_PORT;
	if (!raw) return undefined;
	const parsed = Number.parseInt(raw, 10);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

async function loadOrCreateConfig(path: string): Promise<{ config: CompanionConfig; created: boolean }> {
	if (existsSync(path)) {
		const parsed = JSON.parse(await readFile(path, 'utf8')) as Partial<CompanionConfig>;
		const config: CompanionConfig = {
			port: parsed.port ?? 18923,
			token: typeof parsed.token === 'string' && parsed.token.length > 0 ? parsed.token : randomBytes(16).toString('hex'),
			allowedOrigins: Array.isArray(parsed.allowedOrigins) ? parsed.allowedOrigins.filter((o) => typeof o === 'string') : [],
		};
		// S1: tighten permissions on an existing config that is group/world accessible.
		try {
			const st = await stat(path);
			if ((st.mode & 0o077) !== 0) {
				await chmod(path, 0o600);
				console.warn('Warning: companion config ' + path + ' had loose permissions; tightened to 0o600.');
			}
		} catch { /* best effort */ }
		return { config, created: false };
	}
	const config: CompanionConfig = {
		port: envPort() ?? 18923,
		token: randomBytes(16).toString('hex'),
		allowedOrigins: [],
	};
	await mkdir(dirname(path), { recursive: true, mode: 0o700 });
	await writeFile(path, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
	return { config, created: true };
}

function capOutput(text: string): string {
	return text.length > OUTPUT_CAP ? text.slice(0, OUTPUT_CAP) + '\n[truncated at 100 KB]' : text;
}

type BunProc = { pid: number; kill: () => void };
function killBunProc(proc: BunProc): void {
	try { process.kill(-proc.pid, 'SIGKILL'); } catch { try { proc.kill(); } catch { /* already gone */ } }
}

async function collectCapped(
	stream: ReadableStream<Uint8Array>,
	state: { total: number; overflow: boolean },
	kill: () => void,
): Promise<string> {
	const reader = stream.getReader();
	const chunks: Uint8Array[] = [];
	let captured = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		state.total += value.byteLength;
		if (state.total > 5_000_000 && !state.overflow) { state.overflow = true; kill(); }
		if (captured >= OUTPUT_CAP) continue;
		const keep = value.subarray(0, OUTPUT_CAP - captured);
		chunks.push(keep);
		captured += keep.byteLength;
	}
	const all = new Uint8Array(captured);
	let off = 0;
	for (const c of chunks) { all.set(c, off); off += c.byteLength; }
	return new TextDecoder().decode(all);
}

async function binaryExists(name: string): Promise<boolean> {
	const proc = Bun.spawn(['which', name], { stdout: 'ignore', stderr: 'ignore' });
	return (await proc.exited) === 0;
}

function folderCheckPlan(profile: string): { argv: string[]; binary: string; timeoutMs: number } | null {
	if (profile.startsWith('go')) return { argv: ['go', 'test', './...'], binary: 'go', timeoutMs: 300_000 };
	if (profile.startsWith('rust')) return { argv: ['cargo', 'test', '--quiet'], binary: 'cargo', timeoutMs: 300_000 };
	if (profile.startsWith('dart')) return { argv: ['dart', 'test'], binary: 'dart', timeoutMs: 300_000 };
	if (profile.startsWith('python')) return { argv: ['python3', '-m', 'unittest', 'discover', '-s', '.', '-p', 'test_*.py', '-v'], binary: 'python3', timeoutMs: 300_000 };
	return null;
}

function isValidTestFiles(value: unknown): value is Record<string, string> {
	if (value === undefined) return true;
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const entries = Object.entries(value as Record<string, unknown>);
	if (entries.length > 50) return false;
	return entries.every(([key, val]) =>
		typeof val === 'string' && val.length <= MAX_CODE && !key.startsWith('/') && !key.split('/').includes('..'),
	);
}

function isValidProjectFiles(value: unknown): value is Record<string, string> {
	if (value === undefined) return true;
	return validateProjectFiles(value as Record<string, string>);
}

function isValidArgv(value: unknown): value is string[] {
	if (value === undefined) return true;
	return Array.isArray(value) && value.length <= 8 && value.every((a) => typeof a === 'string' && a.length <= 4096);
}

function isValidStdin(value: unknown): value is string {
	if (value === undefined) return true;
	return typeof value === 'string' && value.length <= 10 * 1024;
}

const configFile = configPath();
const { config, created } = await loadOrCreateConfig(configFile);
if (config.token.length < 16) {
	console.warn('Warning: companion token is shorter than 16 characters (' + config.token.length + '). Consider rotating it in ' + configFile + '.');
}
const port = envPort() ?? config.port;
const allowedOrigins = config.allowedOrigins;

function originAllowed(origin: string | null): boolean {
	return origin === null || allowedOrigins.includes(origin);
}

function jsonResponse(body: unknown, status: number, origin: string | null): Response {
	const headers: Record<string, string> = { 'content-type': 'application/json' };
	if (origin && allowedOrigins.includes(origin)) {
		headers['access-control-allow-origin'] = origin;
		headers['vary'] = 'Origin';
	}
	return new Response(JSON.stringify(body), { status, headers });
}

function originRejected(req: Request): Response | null {
	const origin = req.headers.get('origin');
	if (!originAllowed(origin)) {
		return jsonResponse(
			{ error: 'origin-not-allowed', message: 'Origin ' + origin + ' is not in allowedOrigins in ' + configFile },
			403,
			null,
		);
	}
	return null;
}

function tokenRejected(req: Request): Response | null {
	const provided = req.headers.get('x-stepwise-token') ?? '';
	const a = Buffer.from(provided);
	const b = Buffer.from(config.token);
	const tokenOk = a.length === b.length && timingSafeEqual(a, b);
	if (!tokenOk) {
		return jsonResponse({ error: 'unauthorized', message: 'Missing or wrong x-stepwise-token header.' }, 401, req.headers.get('origin'));
	}
	return null;
}

const server = Bun.serve({
	hostname: '127.0.0.1',
	port,
	async fetch(req) {
		const url = new URL(req.url);
		const origin = req.headers.get('origin');
		if (req.method === 'OPTIONS') {
			if (!originAllowed(origin)) {
				return jsonResponse(
					{ error: 'origin-not-allowed', message: 'Origin ' + origin + ' is not in allowedOrigins in ' + configFile },
					403,
					null,
				);
			}
			const headers: Record<string, string> = {
				'access-control-allow-methods': 'GET, POST, OPTIONS',
				'access-control-allow-headers': 'content-type, x-stepwise-token',
				'access-control-allow-private-network': 'true',
				vary: 'Origin',
			};
			if (origin && allowedOrigins.includes(origin)) headers['access-control-allow-origin'] = origin;
			return new Response(null, { status: 204, headers });
		}
		if (url.pathname === '/health' && req.method === 'GET') {
			const rejected = originRejected(req);
			if (rejected) return rejected;
			return jsonResponse({ ok: true, profiles: PROFILES }, 200, origin);
		}
		if (url.pathname === '/run' && req.method === 'POST') {
			const originProblem = originRejected(req);
			if (originProblem) return originProblem;
			const tokenProblem = tokenRejected(req);
			if (tokenProblem) return tokenProblem;
			let body: { profile?: unknown; code?: unknown; testFiles?: unknown; files?: unknown; argv?: unknown; stdin?: unknown };
			try {
				body = (await req.json()) as typeof body;
			} catch {
				return jsonResponse({ error: 'invalid-json', message: 'Request body must be JSON.' }, 400, origin);
			}
			const profile = body.profile;
			const code = body.code;
			if (typeof profile === 'string' && profile.length > 0 && !PROFILES.includes(profile as ProfileName)) {
				return jsonResponse({ error: 'unknown-profile', message: 'No runner profile named ' + profile + ' in this companion/app yet. The track imports fine; code steps need a runner profile added in src/lib/runner/profiles.ts.' }, 400, origin);
			}
			if (typeof profile !== 'string' || !PROFILES.includes(profile as ProfileName) || typeof code !== 'string' || code.length > MAX_CODE || !isValidTestFiles(body.testFiles) || !isValidProjectFiles(body.files) || !isValidArgv(body.argv) || !isValidStdin(body.stdin)) {
				return jsonResponse({ error: 'invalid-request', message: 'Body needs {profile, code} with code at most 1 MB, valid testFiles, optional files (at most 50 files, each at most 1 MB, 8 MB total, relative paths), argv (at most 8 strings), and stdin (at most 10 KB).' }, 400, origin);
			}
			const result = await runProfile(profile as ProfileName, { code, testFiles: body.testFiles, files: body.files, argv: body.argv, stdin: body.stdin });
			return jsonResponse(result, 200, origin);
		}
		if (url.pathname === '/folder-check' && req.method === 'POST') {
			const originProblem = originRejected(req);
			if (originProblem) return originProblem;
			const tokenProblem = tokenRejected(req);
			if (tokenProblem) return tokenProblem;
			let body: { folder?: unknown; profile?: unknown };
			try {
				body = (await req.json()) as typeof body;
			} catch {
				return jsonResponse({ kind: 'error', error: 'invalid-json', detail: 'Request body must be JSON.' }, 400, origin);
			}
			const folder = body.folder;
			const profile = body.profile;
			const plan = typeof profile === 'string' ? folderCheckPlan(profile) : null;
			if (typeof folder !== 'string' || folder.length === 0 || !plan) {
				return jsonResponse({ kind: 'error', error: 'invalid-request', detail: 'Body needs {folder, profile} with a known profile.' }, 400, origin);
			}
			const resolvedFolder = resolve(folder);
			const info = await stat(resolvedFolder).catch(() => null);
			if (!info || !info.isDirectory()) {
				return jsonResponse({ kind: 'error', error: 'invalid-folder', detail: 'Folder does not exist or is not a directory: ' + resolvedFolder }, 400, origin);
			}
			if (!(await binaryExists(plan.binary))) {
				return jsonResponse({ kind: 'error', detail: 'Tool missing: ' + plan.binary + ' is not on PATH.' }, 200, origin);
			}
			const start = Date.now();
			const spawnOpts: Record<string, unknown> = { cwd: resolvedFolder, stdout: 'pipe', stderr: 'pipe', detached: true };
			const proc = Bun.spawn(plan.argv, spawnOpts as never);
			const kill = () => killBunProc(proc as unknown as BunProc);
			const timer = setTimeout(kill, plan.timeoutMs);
			const streamState = { total: 0, overflow: false };
			const [exitCode, stdout, stderr] = await Promise.all([
				proc.exited,
				collectCapped(proc.stdout as ReadableStream<Uint8Array>, streamState, kill),
				collectCapped(proc.stderr as ReadableStream<Uint8Array>, streamState, kill),
			]);
			clearTimeout(timer);
			const detail = capOutput(stdout + stderr);
			if (Date.now() - start >= plan.timeoutMs && exitCode !== 0) {
				return jsonResponse({ kind: 'timeout', detail: 'Timed out after ' + plan.timeoutMs / 1000 + ' seconds. ' + detail }, 200, origin);
			}
			return jsonResponse({ kind: exitCode === 0 ? 'tests-passed' : 'tests-failed', detail }, 200, origin);
		}
		// POST /import-curriculum {files: Record<string,string>} writes curriculum JSON
		// files under the local content root (env STEPWISE_CONTENT_ROOT, else ./content).
		// Same origin + token gates as /run. A leading "content/" segment on each key
		// is stripped, then the path must match an any-track layout:
		// <track>/track.json, <track>/modules/<module>/module.json, or
		// <track>/README.md (install notes, ignored by the app), or <track>/modules/<module>/lessons/<lesson>.json, where track/module/lesson
		// ids are lowercase kebab ([a-z0-9-], starting with a letter or digit).
		// Any language track id is accepted here; a track whose profile has no runner
		// yet still imports, and its code steps report no-runner until a profile exists.
		// Existing files at the same path are overwritten. One bad path rejects only
		// that file; the rest of the batch still writes. Limits: 1000 files, 1 MB each.
		if (url.pathname === '/import-curriculum' && req.method === 'POST') {
			const originProblem = originRejected(req);
			if (originProblem) return originProblem;
			const tokenProblem = tokenRejected(req);
			if (tokenProblem) return tokenProblem;
			let body: { files?: unknown };
			try {
				body = (await req.json()) as typeof body;
			} catch {
				return jsonResponse({ error: 'invalid-json', message: 'Request body must be JSON.' }, 400, origin);
			}
			if (typeof body.files !== 'object' || body.files === null || Array.isArray(body.files)) {
				return jsonResponse({ error: 'invalid-request', message: 'Body needs {files: Record<string,string>}.' }, 400, origin);
			}
			const contentRoot = resolve(process.env.STEPWISE_CONTENT_ROOT ?? join(process.cwd(), 'content'));
			const pathPattern = /^[a-z0-9][a-z0-9-]*\/(track\.json|README\.md|modules\/[a-z0-9-]+\/(module\.json|lessons\/[a-z0-9-]+\.json))$/;
			const written: string[] = [];
			const rejected: Array<{ path: string; reason: string }> = [];
			let count = 0;
			for (const [rawPath, value] of Object.entries(body.files as Record<string, unknown>)) {
				count++;
				if (count > 1000) { rejected.push({ path: rawPath, reason: 'Batch limit is 1000 files; this file was not sent.' }); continue; }
				if (typeof value !== 'string') { rejected.push({ path: rawPath, reason: 'File content must be text.' }); continue; }
				if (value.length > 1024 * 1024) { rejected.push({ path: rawPath, reason: 'File is over 1 MB.' }); continue; }
				if (!isSafeProjectFilePath(rawPath)) { rejected.push({ path: rawPath, reason: 'Path must be relative, non-empty, and contain no parent-directory segment on either separator.' }); continue; }
				const normalized = rawPath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^content\//, '');
				if (!pathPattern.test(normalized)) { rejected.push({ path: rawPath, reason: 'Path must look like <track>/track.json, <track>/README.md, <track>/modules/<module>/module.json, or <track>/modules/<module>/lessons/<lesson>.json with lowercase kebab ids. README.md is written to disk and ignored by the app.' }); continue; }
				const target = resolve(contentRoot, normalized);
				if (!target.startsWith(contentRoot + '/')) { rejected.push({ path: rawPath, reason: 'Path escapes the content folder.' }); continue; }
				try {
					await mkdir(dirname(target), { recursive: true });
					const parentReal = await realpath(dirname(target));
					const rootReal = await realpath(contentRoot);
					if (parentReal !== rootReal && !parentReal.startsWith(rootReal + sep)) {
						rejected.push({ path: rawPath, reason: 'Path escapes the content folder through a symlink.' });
						continue;
					}
					await writeFile(target, value, 'utf8');
					written.push(normalized);
				} catch (err) {
					rejected.push({ path: rawPath, reason: 'Write failed: ' + (err instanceof Error ? err.message : String(err)) });
				}
			}
			return jsonResponse({ written, rejected }, 200, origin);
		}
		return jsonResponse({ error: 'not-found', message: 'Unknown route: ' + req.method + ' ' + url.pathname }, 404, origin);
	},
});

console.log('Stepwise companion listening on http://127.0.0.1:' + server.port);
console.log('Config: ' + configFile);
if (created) {
	console.log('First run: pairing token (paste into the player Companion box): ' + config.token);
	console.log('To allow a web origin, edit allowedOrigins in the config file, then restart the companion.');
}

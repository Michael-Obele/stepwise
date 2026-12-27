import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readdir, readFile, realpath, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { homedir, networkInterfaces } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { isInsideRootRealpath, readTargetEscapesRoot, writeTargetEscapesRoot } from '#lib/content/pathSafety';
import { mergeProgress, parseProgress, progressCounts } from '#lib/progress/exportImport';
import type { ProgressExport } from '#lib/progress/exportImport';
import { isSafeProjectFilePath, runProfile, validateProjectFiles } from '#lib/runner/profiles';
import type { ProfileName } from '#lib/runner/profiles';

type CompanionConfig = { port: number; token: string; allowedOrigins: string[]; autoAllowPairedOrigins?: boolean };

const PROFILES: ProfileName[] = ['dart-run', 'dart-test', 'go-run', 'go-test', 'rust-run', 'rust-test', 'python-run', 'python-test'];
const MAX_CODE = 1024 * 1024;
const OUTPUT_CAP = 100_000;
const CONTENT_PATH_PATTERN = /^[a-z0-9][a-z0-9-]*\/(track\.json|README\.md|modules\/[a-z0-9-]+\/(module\.json|lessons\/[a-z0-9-]+\.json))$/;

type CompanionFileEntry = { path: string; size: number; mtimeMs: number };

async function scanContentFiles(rootReal: string): Promise<CompanionFileEntry[]> {
	const files: CompanionFileEntry[] = [];
	async function walk(dirAbs: string, prefix: string, depth: number): Promise<void> {
		if (depth > 4) return;
		let entries;
		try {
			entries = await readdir(dirAbs, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			const rel = prefix ? prefix + '/' + entry.name : entry.name;
			const abs = join(dirAbs, entry.name);
			let info;
			try {
				info = await stat(abs);
			} catch {
				continue;
			}
			if (info.isDirectory()) {
				if (depth >= 4) continue;
				try {
					const real = await realpath(abs);
					if (!isInsideRootRealpath(rootReal, real) || real === rootReal) continue;
					await walk(real, rel, depth + 1);
				} catch {
					// Skip directories that vanish or escape the root.
				}
			} else if (info.isFile() && CONTENT_PATH_PATTERN.test(rel)) {
				try {
					const real = await realpath(abs);
					if (!isInsideRootRealpath(rootReal, real) || real === rootReal) continue;
					if (info.size > MAX_CODE) continue;
					files.push({ path: rel, size: info.size, mtimeMs: info.mtimeMs });
				} catch {
					// Skip entries that vanish or cannot be read.
				}
			}
		}
	}
	await walk(rootReal, '', 0);
	return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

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

function isValidCompanionHost(value: string): boolean {
	if (value.length === 0 || value.length > 253) return false;
	if (/\s/.test(value)) return false;
	if (/[:/@?#\\]/.test(value)) return false;
	const labels = value.split('.');
	for (const label of labels) {
		if (label.length === 0 || label.length > 63) return false;
		if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label)) return false;
	}
	if (labels.every((label) => /^\d+$/.test(label))) {
		if (labels.length !== 4) return false;
		for (const label of labels) {
			const n = Number.parseInt(label, 10);
			if (!Number.isInteger(n) || n < 0 || n > 255) return false;
		}
	}
	return true;
}

function companionHost(): string {
	const raw = process.env.STEPWISE_COMPANION_HOST;
	if (raw === undefined) return '127.0.0.1';
	const trimmed = raw.trim();
	if (trimmed.length === 0) return '127.0.0.1';
	if (!isValidCompanionHost(trimmed)) {
		console.error(
			'Error: Invalid STEPWISE_COMPANION_HOST "' + raw + '". Set STEPWISE_COMPANION_HOST to 127.0.0.1, 0.0.0.0, or a specific IPv4 address or hostname (no scheme, path, port, spaces, or credentials).',
		);
		process.exit(1);
	}
	return trimmed;
}

function lanIPv4Addresses(): string[] {
	const seen = new Set<string>();
	const addresses: string[] = [];
	for (const entries of Object.values(networkInterfaces())) {
		for (const entry of entries ?? []) {
			if (entry.family === 'IPv4' && !entry.internal && !seen.has(entry.address)) {
				seen.add(entry.address);
				addresses.push(entry.address);
			}
		}
	}
	return addresses;
}

function isLoopbackHost(host: string): boolean {
	const lower = host.toLowerCase();
	return lower === '127.0.0.1' || lower === 'localhost' || lower === '::1' || lower === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(lower);
}

const boundHost = companionHost();

async function loadOrCreateConfig(path: string): Promise<{ config: CompanionConfig; created: boolean }> {
	if (existsSync(path)) {
		const parsed = JSON.parse(await readFile(path, 'utf8')) as Partial<CompanionConfig>;
		const config: CompanionConfig = {
			port: parsed.port ?? 18923,
			token: typeof parsed.token === 'string' && parsed.token.length > 0 ? parsed.token : randomBytes(16).toString('hex'),
			allowedOrigins: Array.isArray(parsed.allowedOrigins) ? parsed.allowedOrigins.filter((o) => typeof o === 'string') : [],
			autoAllowPairedOrigins: parsed.autoAllowPairedOrigins === true ? true : undefined,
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

function isValidTestFiles(value: unknown): value is Record<string, string> {
	if (value === undefined) return true;
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const entries = Object.entries(value as Record<string, unknown>);
	if (entries.length > 50) return false;
	return entries.every(([key, val]) =>
		typeof val === 'string' && val.length <= MAX_CODE && isSafeProjectFilePath(key),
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

function isValidDemoMain(value: unknown): value is string {
	if (value === undefined) return true;
	return typeof value === 'string' && value.length <= 16000;
}

const configFile = configPath();
const { config, created } = await loadOrCreateConfig(configFile);
if (config.token.length < 16) {
	console.warn('Warning: companion token is shorter than 16 characters (' + config.token.length + '). Consider rotating it in ' + configFile + '.');
}
const port = envPort() ?? config.port;
const allowedOrigins = config.allowedOrigins;
// Auto-pair mode (persisted via autoAllowPairedOrigins) survives origins being
// added; a hand-written non-empty allowlist without the flag stays explicit.
const explicitAllowlist = config.allowedOrigins.length > 0 && config.autoAllowPairedOrigins !== true;
const autoPairOrigins = !explicitAllowlist;
const contentRoot = resolve(process.env.STEPWISE_CONTENT_ROOT ?? join(process.cwd(), 'content'));

// Device-to-device progress sync store, kept next to companion.json (0600).
// The companion is the shared meeting point: each browser posts its own
// progress, gets the merged copy back, and merges that into its own storage.
const syncStorePath = join(dirname(configFile), 'progress-sync.json');

function emptyProgressExport(): ProgressExport {
	return { schema: 1, exportedAt: new Date().toISOString(), finished: {}, answers: {}, settings: {} };
}

async function readSyncStore(): Promise<ProgressExport> {
	let text: string;
	try {
		text = await readFile(syncStorePath, 'utf8');
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code === 'ENOENT') return emptyProgressExport();
		throw err;
	}
	try {
		return parseProgress(text);
	} catch (err) {
		// A corrupt store must not wedge sync forever: keep the bad file as
		// .bak for inspection, start empty, and say so on stderr only.
		const backupPath = syncStorePath + '.bak';
		console.error(
			'Warning: progress sync store ' + syncStorePath + ' is unreadable (' + (err instanceof Error ? err.message : String(err)) + '). Backing it up to ' + backupPath + ' and starting empty.',
		);
		await rename(syncStorePath, backupPath);
		return emptyProgressExport();
	}
}

async function writeSyncStore(data: ProgressExport): Promise<void> {
	const dir = dirname(syncStorePath);
	await mkdir(dir, { recursive: true, mode: 0o700 });
	const tempPath = join(dir, '.progress-sync-' + randomBytes(6).toString('hex') + '.tmp');
	try {
		await writeFile(tempPath, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
		await rename(tempPath, syncStorePath);
	} catch (err) {
		// Never leave a half-written temp file behind; keep the original error.
		await unlink(tempPath).catch(() => {});
		throw err;
	}
}

// Serialize read-merge-write so two syncs at once cannot lose one side's progress.
let syncQueue: Promise<unknown> = Promise.resolve();
function withSyncLock<T>(fn: () => Promise<T>): Promise<T> {
	const run = syncQueue.then(fn, fn);
	syncQueue = run.catch(() => {});
	return run;
}

type CompanionDevice = { id: string; origin: string; kind: 'mobile' | 'tablet' | 'desktop' | 'unknown'; label: string; userAgent: string; firstSeen: number; lastSeen: number };

const devicesPath = join(dirname(configFile), 'devices.json');
const devices = new Map<string, CompanionDevice>();

function classifyDevice(userAgent: string): CompanionDevice['kind'] {
	if (/ipad|tablet/i.test(userAgent)) return 'tablet';
	if (/mobi|android|iphone|ipod/i.test(userAgent)) return 'mobile';
	if (/windows|macintosh|linux|x11|cros/i.test(userAgent)) return 'desktop';
	return 'unknown';
}

function deviceLabel(kind: CompanionDevice['kind'], origin: string): string {
	const kindLabels: Record<CompanionDevice['kind'], string> = { mobile: 'Phone', tablet: 'Tablet', desktop: 'Computer', unknown: 'Device' };
	let host: string;
	try {
		host = new URL(origin).hostname;
	} catch {
		host = origin;
	}
	return kindLabels[kind] + ' · ' + host;
}

async function writeDevicesStore(sorted: CompanionDevice[]): Promise<void> {
	const dir = dirname(devicesPath);
	await mkdir(dir, { recursive: true, mode: 0o700 });
	const tempPath = join(dir, '.devices-' + randomBytes(6).toString('hex') + '.tmp');
	try {
		await writeFile(tempPath, JSON.stringify(sorted, null, 2) + '\n', { mode: 0o600 });
		await rename(tempPath, devicesPath);
	} catch (err) {
		await unlink(tempPath).catch(() => {});
		throw err;
	}
}

let deviceQueue: Promise<unknown> = Promise.resolve();
function queuePersist(): Promise<void> {
	const run = deviceQueue.then(async () => {
		try {
			await writeDevicesStore([...devices.values()].sort((a, b) => b.lastSeen - a.lastSeen));
		} catch (err) {
			console.warn('Warning: could not save devices to ' + devicesPath + ' (' + (err instanceof Error ? err.message : String(err)) + ').');
		}
	});
	deviceQueue = run.catch(() => {});
	return run;
}

let devicesLoadPromise: Promise<void> | null = null;
function loadDevices(): Promise<void> {
	if (!devicesLoadPromise) {
		devicesLoadPromise = (async () => {
			let text: string;
			try {
				text = await readFile(devicesPath, 'utf8');
			} catch (err) {
				if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
				console.warn('Warning: device store ' + devicesPath + ' could not be read (' + (err instanceof Error ? err.message : String(err)) + '). Starting with no devices.');
				return;
			}
			try {
				const parsed = JSON.parse(text) as unknown;
				const list = Array.isArray(parsed) ? parsed : (parsed as { devices?: unknown } | null)?.devices;
				if (!Array.isArray(list)) throw new Error('expected an array of devices');
				for (const entry of list) {
					if (typeof entry !== 'object' || entry === null) continue;
					const candidate = entry as Partial<CompanionDevice>;
					if (typeof candidate.id !== 'string' || candidate.id.length === 0 || typeof candidate.origin !== 'string') continue;
					const userAgent = typeof candidate.userAgent === 'string' ? candidate.userAgent : '';
					const kind: CompanionDevice['kind'] =
						candidate.kind === 'mobile' || candidate.kind === 'tablet' || candidate.kind === 'desktop' || candidate.kind === 'unknown' ? candidate.kind : classifyDevice(userAgent);
					devices.set(candidate.id, {
						id: candidate.id,
						origin: candidate.origin,
						kind,
						label: typeof candidate.label === 'string' && candidate.label.length > 0 ? candidate.label : deviceLabel(kind, candidate.origin),
						userAgent,
						firstSeen: typeof candidate.firstSeen === 'number' && Number.isFinite(candidate.firstSeen) ? candidate.firstSeen : 0,
						lastSeen: typeof candidate.lastSeen === 'number' && Number.isFinite(candidate.lastSeen) ? candidate.lastSeen : 0,
					});
				}
			} catch (err) {
				console.warn('Warning: device store ' + devicesPath + ' is unreadable (' + (err instanceof Error ? err.message : String(err)) + '). Starting with no devices.');
				devices.clear();
			}
		})();
	}
	return devicesLoadPromise;
}

async function recordDevice(req: Request): Promise<void> {
	const origin = req.headers.get('origin');
	if (!origin) return;
	await loadDevices();
	const userAgent = req.headers.get('user-agent') ?? '';
	const id = createHash('sha256').update(origin + '|' + userAgent).digest('hex').slice(0, 16);
	const now = Date.now();
	const existing = devices.get(id);
	if (!existing) {
		const kind = classifyDevice(userAgent);
		const label = deviceLabel(kind, origin);
		devices.set(id, { id, origin, kind, label, userAgent, firstSeen: now, lastSeen: now });
		console.log('Device connected: ' + label + ' (' + origin + ')');
		await queuePersist();
	} else if (now - existing.lastSeen > 60_000) {
		existing.lastSeen = now;
		await queuePersist();
	}
}

function isImplicitLoopbackActive(): boolean {
	return autoPairOrigins && isLoopbackHost(boundHost);
}

function isLoopbackOrigin(origin: string): boolean {
	try {
		const hostname = new URL(origin).hostname.toLowerCase();
		return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
	} catch {
		return false;
	}
}

function originAllowed(origin: string | null): boolean {
	if (origin === null) return true;
	if (allowedOrigins.includes(origin)) return true;
	return isImplicitLoopbackActive() && isLoopbackOrigin(origin);
}

function jsonResponse(body: unknown, status: number, origin: string | null, extraHeaders?: Record<string, string>): Response {
	const headers: Record<string, string> = { 'content-type': 'application/json' };
	if (origin && originAllowed(origin)) {
		headers['access-control-allow-origin'] = origin;
		headers['vary'] = 'Origin';
	}
	if (extraHeaders) Object.assign(headers, extraHeaders);
	return new Response(JSON.stringify(body), { status, headers });
}

function originRejectedBody(): { error: string; message: string } {
	// Generic on purpose: the 403 body must not echo the rejected Origin or
	// disclose filesystem paths such as the companion config location.
	return { error: 'origin-not-allowed', message: 'Origin is not allowed.' };
}

function originRejected(req: Request): Response | null {
	const origin = req.headers.get('origin');
	if (!originAllowed(origin)) {
		// Reflect ACAO so browsers can read the generic error body and clients
		// can classify it; the body itself stays generic (no origin/path echo).
		return jsonResponse(originRejectedBody(), 403, null, origin ? { 'access-control-allow-origin': origin, vary: 'Origin' } : undefined);
	}
	return null;
}

function tokenRejected(req: Request): Response | null {
	const provided = req.headers.get('x-stepwise-token') ?? '';
	const a = Buffer.from(provided);
	const b = Buffer.from(config.token);
	const tokenOk = a.length === b.length && timingSafeEqual(a, b);
	if (!tokenOk) {
		const origin = req.headers.get('origin');
		return jsonResponse({ error: 'unauthorized', message: 'Missing or wrong x-stepwise-token header.' }, 401, null, origin ? { 'access-control-allow-origin': origin, vary: 'Origin' } : undefined);
	}
	return null;
}

let server: ReturnType<typeof Bun.serve>;
try {
	server = Bun.serve({
		hostname: boundHost,
		port,
		async fetch(req) {
			const url = new URL(req.url);
			const origin = req.headers.get('origin');
			if (req.method === 'OPTIONS') {
				// Preflight always answers 204 with the request Origin reflected:
				// it grants nothing, and gating it would keep browsers from ever
				// reaching handlers (e.g. pair-verify auto-add) from new origins.
				const headers: Record<string, string> = {
					'access-control-allow-origin': origin ?? '*',
					'access-control-allow-methods': 'GET, POST, OPTIONS',
					'access-control-allow-headers': 'content-type, x-stepwise-token',
					'access-control-allow-private-network': 'true',
					vary: 'Origin',
				};
				return new Response(null, { status: 204, headers });
			}
			if (url.pathname === '/health' && req.method === 'GET') {
				const rejected = originRejected(req);
				if (rejected) return rejected;
				return jsonResponse({ ok: true, profiles: PROFILES, demoMain: true, lanAddresses: lanIPv4Addresses() }, 200, origin);
			}
			if (url.pathname === '/devices' && req.method === 'GET') {
				const originProblem = originRejected(req);
				if (originProblem) return originProblem;
				const tokenProblem = tokenRejected(req);
				if (tokenProblem) return tokenProblem;
				await loadDevices();
				const sortedDevices = [...devices.values()].sort((a, b) => b.lastSeen - a.lastSeen);
				return jsonResponse({ devices: sortedDevices }, 200, origin);
			}
			if (url.pathname === '/pair-verify' && req.method === 'POST') {
				const tokenProblem = tokenRejected(req);
				if (tokenProblem) return tokenProblem;
				if (origin && !originAllowed(origin)) {
					// A valid token is an explicit trust gesture: always auto-add.
					// The persisted flag is written only in auto mode at load, so
					// explicit-list configs keep implicit loopback trust off.
					if (!allowedOrigins.includes(origin)) allowedOrigins.push(origin);
					if (autoPairOrigins) config.autoAllowPairedOrigins = true;
					try {
						const dir = dirname(configFile);
						await mkdir(dir, { recursive: true, mode: 0o700 });
						const tempPath = join(dir, '.companion-' + randomBytes(6).toString('hex') + '.tmp');
						try {
							await writeFile(tempPath, JSON.stringify({ port: config.port, token: config.token, allowedOrigins: [...allowedOrigins], ...(autoPairOrigins ? { autoAllowPairedOrigins: true } : {}) }, null, 2) + '\n', { mode: 0o600 });
							await rename(tempPath, configFile);
						} catch (err) {
							await unlink(tempPath).catch(() => {});
							throw err;
						}
						console.log('Paired origin saved to allowedOrigins: ' + origin);
					} catch (err) {
						console.warn('Warning: could not save paired origin ' + origin + ' to ' + configFile + ' (' + (err instanceof Error ? err.message : String(err)) + '). It will be allowed for this run only.');
					}
				}
				await recordDevice(req);
				return jsonResponse({ ok: true, profiles: PROFILES, demoMain: true }, 200, origin);
			}
			if (url.pathname === '/run' && req.method === 'POST') {
				const originProblem = originRejected(req);
				if (originProblem) return originProblem;
				const tokenProblem = tokenRejected(req);
				if (tokenProblem) return tokenProblem;
				let body: { profile?: unknown; code?: unknown; testFiles?: unknown; files?: unknown; argv?: unknown; stdin?: unknown; demoMain?: unknown };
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
				if (typeof profile !== 'string' || !PROFILES.includes(profile as ProfileName) || typeof code !== 'string' || code.length > MAX_CODE || !isValidTestFiles(body.testFiles) || !isValidProjectFiles(body.files) || !isValidArgv(body.argv) || !isValidStdin(body.stdin) || !isValidDemoMain(body.demoMain)) {
					return jsonResponse({ error: 'invalid-request', message: 'Body needs {profile, code} with code at most 1 MB, valid testFiles, optional files (at most 50 files, each at most 1 MB, 8 MB total, relative paths), argv (at most 8 strings), stdin (at most 10 KB), and optional demoMain (at most 16000 characters, cannot combine with testFiles).' }, 400, origin);
				}
				await recordDevice(req);
				const result = await runProfile(profile as ProfileName, { code, testFiles: body.testFiles, files: body.files, argv: body.argv, stdin: body.stdin, demoMain: body.demoMain });
				return jsonResponse(result, 200, origin);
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
					if (!CONTENT_PATH_PATTERN.test(normalized)) { rejected.push({ path: rawPath, reason: 'Path must look like <track>/track.json, <track>/README.md, <track>/modules/<module>/module.json, or <track>/modules/<module>/lessons/<lesson>.json with lowercase kebab ids. README.md is written to disk and ignored by the app.' }); continue; }
					const target = resolve(contentRoot, normalized);
					if (!target.startsWith(contentRoot + '/')) { rejected.push({ path: rawPath, reason: 'Path escapes the content folder.' }); continue; }
					try {
						await mkdir(dirname(target), { recursive: true });
						const rootReal = await realpath(contentRoot);
						// F3: parent must realpath inside the root, an existing target
						// file must not be a symlink, and its final realpath (when it
						// exists) must stay inside the root; writeFile follows links.
						if (await writeTargetEscapesRoot(rootReal, target)) {
							rejected.push({ path: rawPath, reason: 'Path escapes the content folder through a symlink.' });
							continue;
						}
						await writeFile(target, value, 'utf8');
						written.push(normalized);
					} catch (err) {
						rejected.push({ path: rawPath, reason: 'Write failed: ' + (err instanceof Error ? err.message : String(err)) });
					}
				}
				return jsonResponse({ written, rejected, targetDir: contentRoot }, 200, origin);
			}
			// POST /delete-track {track: string} removes one installed track folder under
			// the local content root. Same origin + token gates as /run. The id is checked
			// as a single kebab-case folder name, and its realpath must stay inside the
			// content root, so traversal and symlink escapes are refused.
			if (url.pathname === '/delete-track' && req.method === 'POST') {
				const originProblem = originRejected(req);
				if (originProblem) return originProblem;
				const tokenProblem = tokenRejected(req);
				if (tokenProblem) return tokenProblem;
				let body: { track?: unknown };
				try {
					body = (await req.json()) as typeof body;
				} catch {
					return jsonResponse({ error: 'invalid-json', message: 'Request body must be JSON.' }, 400, origin);
				}
				if (typeof body.track !== 'string' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(body.track)) {
					return jsonResponse({ error: 'invalid-request', message: 'Body needs {track: string} with a lowercase kebab track id.' }, 400, origin);
				}
				const trackId = body.track;
				let rootReal: string;
				try {
					rootReal = await realpath(contentRoot);
				} catch {
					return jsonResponse({ error: 'delete-failed', message: 'Content folder could not be read.' }, 500, origin);
				}
				const target = join(contentRoot, trackId);
				let targetReal: string;
				try {
					targetReal = await realpath(target);
				} catch {
					return jsonResponse({ error: 'not-found', message: 'Track "' + trackId + '" is not in the content folder.' }, 404, origin);
				}
				if (targetReal === rootReal || !isInsideRootRealpath(rootReal, targetReal)) {
					return jsonResponse({ error: 'invalid-request', message: 'Track path escapes the content folder.' }, 400, origin);
				}
				const targetStat = await stat(target).catch(() => null);
				if (targetStat && !targetStat.isDirectory()) {
					return jsonResponse({ error: 'invalid-request', message: 'Track path is not a folder.' }, 400, origin);
				}
				try {
					await rm(target, { recursive: true, force: false });
				} catch (err) {
					console.error('Delete track failed: ' + (err instanceof Error ? err.message : String(err)));
					return jsonResponse({ error: 'delete-failed', message: 'Could not delete the track folder.' }, 500, origin);
				}
				return jsonResponse({ ok: true, deleted: trackId }, 200, origin);
			}
			// POST /sync {progress: ProgressExport} merges one browser's progress
			// into the companion's shared store and answers the merged copy plus
			// counts. Same origin + token gates as /run. The store is next to
			// companion.json (progress-sync.json, 0600) and is written atomically.
			if (url.pathname === '/sync' && req.method === 'POST') {
				const originProblem = originRejected(req);
				if (originProblem) return originProblem;
				const tokenProblem = tokenRejected(req);
				if (tokenProblem) return tokenProblem;
				// Reject an oversized body before buffering or parsing it. The
				// declared length is the cheap check; the text check covers a
				// missing or lying Content-Length. 5 MB is far above a real
				// progress export. Other routes keep their own limits for now.
				const MAX_SYNC_BODY = 5 * 1024 * 1024;
				const declaredLength = Number.parseInt(req.headers.get('content-length') ?? '', 10);
				if (Number.isFinite(declaredLength) && declaredLength > MAX_SYNC_BODY) {
					return jsonResponse({ error: 'progress-too-large', message: 'Progress file is too large.' }, 413, origin);
				}
				let rawText: string;
				try {
					rawText = await req.text();
				} catch {
					return jsonResponse({ error: 'invalid-json', message: 'Request body must be JSON.' }, 400, origin);
				}
				if (rawText.length > MAX_SYNC_BODY) {
					return jsonResponse({ error: 'progress-too-large', message: 'Progress file is too large.' }, 413, origin);
				}
				let body: { progress?: unknown };
				try {
					body = JSON.parse(rawText) as typeof body;
				} catch {
					return jsonResponse({ error: 'invalid-json', message: 'Request body must be JSON.' }, 400, origin);
				}
				if (typeof body !== 'object' || body === null || typeof body.progress !== 'object' || body.progress === null) {
					return jsonResponse({ error: 'invalid-request', message: 'Body needs {progress: ProgressExport}.' }, 400, origin);
				}
				let incoming: ProgressExport;
				try {
					incoming = parseProgress(JSON.stringify(body.progress));
				} catch (err) {
					return jsonResponse({ error: 'invalid-progress', message: 'Progress body is not a valid progress export. ' + (err instanceof Error ? err.message : String(err)) }, 400, origin);
				}
				try {
					const result = await withSyncLock(async () => {
						const merged = mergeProgress(await readSyncStore(), incoming);
						await writeSyncStore(merged);
						return { merged, counts: progressCounts(merged) };
					});
					await recordDevice(req);
					return jsonResponse({ ok: true, merged: result.merged, counts: result.counts }, 200, origin);
				} catch (err) {
					// The body stays generic: a raw error can carry absolute paths
					// (the sync store, its temp file, or the config dir).
					console.error('Progress sync failed: ' + (err instanceof Error ? err.message : String(err)));
					return jsonResponse({ error: 'sync-failed', message: 'Could not save synced progress.' }, 500, origin);
				}
			}
			// GET /content/catalog lists the import-layout files under the local
			// content root with their size and mtime, so another browser can
			// cache them. Same origin + token gates as /run.
			if (url.pathname === '/content/catalog' && req.method === 'GET') {
				const originProblem = originRejected(req);
				if (originProblem) return originProblem;
				const tokenProblem = tokenRejected(req);
				if (tokenProblem) return tokenProblem;
				let rootReal: string;
				try {
					rootReal = await realpath(contentRoot);
					if (!(await stat(rootReal)).isDirectory()) {
						await recordDevice(req);
						return jsonResponse({ files: [] }, 200, origin);
					}
				} catch (err) {
					const code = (err as NodeJS.ErrnoException).code;
					if (code === 'ENOENT' || code === 'ENOTDIR') {
						await recordDevice(req);
						return jsonResponse({ files: [] }, 200, origin);
					}
					return jsonResponse({ error: 'catalog-failed', message: 'Could not read the content folder.' }, 500, origin);
				}
				const files = await scanContentFiles(rootReal);
				await recordDevice(req);
				return jsonResponse({ files }, 200, origin);
			}
			// GET /content/file?path=<p> serves one import-layout file as UTF-8
			// text. Same gates as /run; paths and symlink escapes are refused
			// and files over 1 MB are rejected with 413.
			if (url.pathname === '/content/file' && req.method === 'GET') {
				const originProblem = originRejected(req);
				if (originProblem) return originProblem;
				const tokenProblem = tokenRejected(req);
				if (tokenProblem) return tokenProblem;
				const rel = url.searchParams.get('path') ?? '';
				if (!isSafeProjectFilePath(rel) || !CONTENT_PATH_PATTERN.test(rel)) {
					return jsonResponse({ error: 'invalid-path', message: 'Path must look like <track>/track.json, <track>/README.md, <track>/modules/<module>/module.json, or <track>/modules/<module>/lessons/<lesson>.json with lowercase kebab ids.' }, 400, origin);
				}
				let rootReal: string;
				try {
					rootReal = await realpath(contentRoot);
				} catch {
					return jsonResponse({ error: 'not-found', message: 'Content file not found.' }, 404, origin);
				}
				const target = resolve(contentRoot, rel);
				if (!target.startsWith(contentRoot + '/')) {
					return jsonResponse({ error: 'invalid-path', message: 'Path escapes the content folder.' }, 400, origin);
				}
				if (await readTargetEscapesRoot(rootReal, target)) {
					return jsonResponse({ error: 'invalid-path', message: 'Path escapes the content folder through a symlink.' }, 400, origin);
				}
				let real: string;
				let info;
				try {
					real = await realpath(target);
					if (!isInsideRootRealpath(rootReal, real) || real === rootReal) {
						return jsonResponse({ error: 'invalid-path', message: 'Path escapes the content folder.' }, 400, origin);
					}
					info = await stat(real);
					if (!info.isFile()) {
						return jsonResponse({ error: 'not-found', message: 'Content file not found.' }, 404, origin);
					}
				} catch {
					return jsonResponse({ error: 'not-found', message: 'Content file not found.' }, 404, origin);
				}
				if (info.size > MAX_CODE) {
					return jsonResponse({ error: 'file-too-large', message: 'File is over 1 MB.' }, 413, origin);
				}
				let text: string;
				try {
					text = await readFile(real, 'utf8');
				} catch {
					return jsonResponse({ error: 'not-found', message: 'Content file could not be read.' }, 404, origin);
				}
				await recordDevice(req);
				return jsonResponse({ path: rel, text, size: info.size, mtimeMs: info.mtimeMs }, 200, origin);
			}
			return jsonResponse({ error: 'not-found', message: 'Unknown route: ' + req.method + ' ' + url.pathname }, 404, origin);
		},
	});
} catch (err) {
	const code = err instanceof Error ? (err as Error & { code?: string }).code : undefined;
	if (code === 'EADDRINUSE') {
		console.error('Port ' + port + ' is already in use. Another Stepwise companion is probably already running on this machine, and you can just use it: open the dashboard and pair.');
		console.error('');
		console.error('To stop the old one instead:');
		console.error('  Linux/macOS:  lsof -ti :' + port + ' | xargs kill');
		console.error('  Windows:      netstat -ano | findstr :' + port + '   then   taskkill /PID <pid> /F');
		console.error('');
		console.error('Or run this one on another port:');
		console.error('  Linux/macOS:  STEPWISE_COMPANION_PORT=<port> bun stepwise-companion.mjs');
		console.error('  Windows:      set STEPWISE_COMPANION_PORT=<port> && bun stepwise-companion.mjs');
		console.error('');
		// Everything needed to pair with the copy that already owns the port,
		// printed so it can be used without hunting for it or stopping it.
		console.error('Info for the running copy:');
		console.error('  Bundle: ' + (import.meta as ImportMeta & { path?: string }).path);
		const launcher = [join(homedir(), '.local', 'bin', 'stepwise-companion'), join(homedir(), '.local', 'bin', 'stepwise-companion.cmd')].find((candidate) => existsSync(candidate));
		if (launcher) console.error('  Launcher: ' + launcher);
		console.error('  Config: ' + configFile);
		console.error('  Port: ' + port);
		console.error('  Pairing token: ' + config.token);
		console.error('  Keep the token private: anyone with it can run code on this machine.');
	} else {
		console.error('The companion could not start: ' + (err instanceof Error ? err.message : String(err)));
	}
	process.exit(1);
}

console.log('Stepwise companion listening on http://' + boundHost + ':' + server.port);
if (!isLoopbackHost(boundHost)) {
	console.log('Warning: companion is bound to ' + boundHost + ', not loopback only. Anyone on this network with the token can run code here. Use only on a trusted network, and stop the companion (Ctrl+C) when done.');
	for (const address of lanIPv4Addresses()) {
		console.log('Companion LAN address: http://' + address + ':' + server.port);
	}
}
if (isImplicitLoopbackActive()) {
	console.log('Implicit loopback origins: active. On this loopback bind, pages served from localhost, 127.0.0.1, or [::1] on any port are accepted.');
} else {
	console.log('Implicit loopback origins: inactive. Pages served from localhost, 127.0.0.1, or [::1] are not accepted unless listed in allowedOrigins.');
}
console.log('Config: ' + configFile);
console.log('Content root: ' + contentRoot);
console.log('Pairing from a new origin saves it to allowedOrigins automatically; no restart needed.');
if (isLoopbackHost(boundHost)) console.log('Phone or internet access: expose this companion over HTTPS (Tailscale Funnel or a tunnel — see Setup > Run code on the site). Never port-forward this plain http address.');
if (created) {
	console.log('First run: pairing token (paste into the player Companion box): ' + config.token);
}

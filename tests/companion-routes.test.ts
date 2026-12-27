import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, mkdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const repoRoot = resolve(import.meta.dir, '..');
const port = 18998;
const base = 'http://127.0.0.1:' + port;
const token = '0123456789abcdef0123456789abcdef';

let tmpRoot = '';
let configPath = '';
let contentRoot = '';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let proc: any;

interface HttpResult {
	status: number;
	body: any;
	text: string;
	headers: Record<string, string | string[] | undefined>;
}

function httpCall(
	method: string,
	path: string,
	options?: { origin?: string; token?: string; body?: unknown; base?: string; userAgent?: string },
): Promise<HttpResult> {
	return new Promise((resolvePromise, rejectPromise) => {
		const headers: Record<string, string> = {};
		if (options?.origin) headers.origin = options.origin;
		if (options?.token) headers['x-stepwise-token'] = options.token;
		if (options?.userAgent) headers['user-agent'] = options.userAgent;
		if (options?.body !== undefined) headers['content-type'] = 'application/json';
		const req = httpRequest((options?.base ?? base) + path, { method, headers }, (res) => {
			const chunks: Buffer[] = [];
			res.on('data', (chunk: Buffer) => chunks.push(chunk));
			res.on('end', () => {
				const text = Buffer.concat(chunks).toString('utf8');
				let body: any = null;
				try {
					body = JSON.parse(text);
				} catch {
					body = null;
				}
				resolvePromise({ status: res.statusCode ?? 0, body, text, headers: res.headers });
			});
		});
		req.on('error', rejectPromise);
		if (options?.body !== undefined) req.write(JSON.stringify(options.body));
		req.end();
	});
}

const ISO = '2026-01-02T03:04:05.000Z';

function progressPayload() {
	return {
		schema: 1 as const,
		exportedAt: ISO,
		finished: {
			'go/01-hello': { finishedAt: ISO, skipped: [], attested: [0], verified: [1] },
		} as Record<string, { finishedAt: string; skipped: number[]; attested: number[]; verified: number[] }>,
		answers: {
			'go/01-hello#0': { picked: 2, updatedAt: ISO },
		} as Record<string, { picked?: number; updatedAt: string }>,
		settings: {},
	};
}

async function pollHealth(): Promise<HttpResult> {
	const deadline = Date.now() + 5000;
	let lastError: unknown;
	while (Date.now() < deadline) {
		try {
			const result = await httpCall('GET', '/health');
			if (result.status === 200) return result;
			lastError = new Error('health status ' + result.status + ': ' + result.text);
		} catch (err) {
			lastError = err;
		}
		await Bun.sleep(100);
	}
	throw new Error(
		'companion did not become healthy within 5s: ' +
			(lastError instanceof Error ? lastError.message : String(lastError)),
	);
}

type IsolatedCompanion = { proc: ReturnType<typeof Bun.spawn>; base: string };

async function startIsolatedCompanion(portNum: number, cfgPath: string, allowedOrigins: string[], options?: { preserveConfig?: boolean; env?: Record<string, string> }): Promise<IsolatedCompanion> {
	if (!options?.preserveConfig) {
		await writeFile(cfgPath, JSON.stringify({ port: portNum, token, allowedOrigins }, null, 2) + '\n', { mode: 0o600 });
	}
	const isoBase = 'http://127.0.0.1:' + portNum;
	const isoProc = Bun.spawn(['bun', join(repoRoot, 'companion/index.ts')], {
		cwd: repoRoot,
		env: {
			...process.env,
			STEPWISE_COMPANION_CONFIG: cfgPath,
			STEPWISE_COMPANION_PORT: String(portNum),
			STEPWISE_CONTENT_ROOT: contentRoot,
			...(options?.env ?? {}),
		},
		stdout: 'pipe',
		stderr: 'pipe',
	});
	const deadline = Date.now() + 5000;
	let healthy = false;
	while (Date.now() < deadline) {
		try {
			const probe = await httpCall('GET', '/health', { base: isoBase });
			if (probe.status === 200) {
				healthy = true;
				break;
			}
		} catch {
			/* companion not up yet */
		}
		await Bun.sleep(100);
	}
	if (!healthy) {
		try {
			isoProc.kill('SIGKILL');
		} catch {
			/* already gone */
		}
		throw new Error('isolated companion on port ' + portNum + ' did not become healthy');
	}
	return { proc: isoProc, base: isoBase };
}

async function stopCompanion(proc: ReturnType<typeof Bun.spawn>): Promise<void> {
	try {
		proc.kill('SIGTERM');
	} catch {
		/* already gone */
	}
	const exited = await Promise.race([
		Promise.resolve(proc.exited).then(() => true),
		Bun.sleep(2000).then(() => false),
	]);
	if (!exited) {
		try {
			proc.kill('SIGKILL');
		} catch {
			/* already gone */
		}
		await Promise.race([Promise.resolve(proc.exited), Bun.sleep(2000)]);
	}
	proc.exited?.catch?.(() => {});
}

beforeAll(async () => {
	tmpRoot = await mkdtemp(join(tmpdir(), 'stepwise-companion-test-'));
	configPath = join(tmpRoot, 'companion.json');
	contentRoot = join(tmpRoot, 'content');
	await mkdir(contentRoot, { recursive: true });
	await writeFile(
		configPath,
		JSON.stringify({ port, token, allowedOrigins: [] }, null, 2) + '\n',
		{ mode: 0o600 },
	);
	proc = Bun.spawn(['bun', join(repoRoot, 'companion/index.ts')], {
		cwd: repoRoot,
		env: {
			...process.env,
			STEPWISE_COMPANION_CONFIG: configPath,
			STEPWISE_COMPANION_PORT: String(port),
			STEPWISE_CONTENT_ROOT: contentRoot,
		},
		stdout: 'pipe',
		stderr: 'pipe',
	});
	await pollHealth();
});

afterAll(async () => {
	if (proc) {
		try {
			proc.kill('SIGTERM');
		} catch {
			/* already gone */
		}
		const exited = await Promise.race([
			Promise.resolve(proc.exited).then(() => true),
			Bun.sleep(2000).then(() => false),
		]);
		if (!exited) {
			try {
				proc.kill('SIGKILL');
			} catch {
				/* already gone */
			}
			await Promise.race([Promise.resolve(proc.exited), Bun.sleep(2000)]);
		}
		proc.exited?.catch?.(() => {});
		proc = null;
		// The test port must be free once the companion is gone.
		let portStillOpen = false;
		try {
			await httpCall('GET', '/health');
			portStillOpen = true;
		} catch {
			portStillOpen = false;
		}
		if (portStillOpen) throw new Error('port ' + port + ' still answers after companion kill');
	}
	if (tmpRoot) await rm(tmpRoot, { recursive: true, force: true });
});

describe('companion routes', () => {
	test('GET /health without Origin returns ok and the expected profiles', async () => {
		const result = await httpCall('GET', '/health');
		expect(result.status).toBe(200);
		expect(result.body.ok).toBe(true);
		expect(Array.isArray(result.body.profiles)).toBe(true);
		expect(result.body.profiles).toContain('go-run');
		expect(result.body.profiles).toContain('python-test');
		expect(result.body.demoMain).toBe(true);
		expect(Array.isArray(result.body.lanAddresses)).toBe(true);
		expect(result.body.lanAddresses.every((address: unknown) => typeof address === 'string')).toBe(true);
	});

	test('disallowed Origin gets a generic 403 with no reflected Origin or config path', async () => {
		const result = await httpCall('GET', '/health', { origin: 'https://evil.example' });
		expect(result.status).toBe(403);
		expect(result.body.error).toBe('origin-not-allowed');
		expect(result.body.origin).toBeUndefined();
		expect(result.body.configPath).toBeUndefined();
		expect(result.headers['access-control-allow-origin']).toBe('https://evil.example');
		expect(result.headers.vary).toBe('Origin');
		expect(result.text).not.toContain(configPath);
		expect(result.text).not.toContain('evil.example');
	});

	test('POST /run without token gets 401', async () => {
		const result = await httpCall('POST', '/run', {
			body: { profile: 'go-run', code: 'package main' },
		});
		expect(result.status).toBe(401);
	});

	test('POST /import-curriculum without token gets 401', async () => {
		const result = await httpCall('POST', '/import-curriculum', { body: { files: {} } });
		expect(result.status).toBe(401);
	});

	test('POST /pair-verify without token gets 401', async () => {
		const result = await httpCall('POST', '/pair-verify', { body: {} });
		expect(result.status).toBe(401);
		expect(result.body.error).toBe('unauthorized');
	});

	test('POST /pair-verify with wrong token gets 401', async () => {
		const result = await httpCall('POST', '/pair-verify', {
			token: 'wrong-token-wrong-token-wrong',
			body: {},
		});
		expect(result.status).toBe(401);
		expect(result.body.error).toBe('unauthorized');
	});

	test('POST /pair-verify with right token gets 200 and profiles', async () => {
		const result = await httpCall('POST', '/pair-verify', { token, body: {} });
		expect(result.status).toBe(200);
		expect(result.body.ok).toBe(true);
		expect(Array.isArray(result.body.profiles)).toBe(true);
		expect(result.body.profiles).toContain('python-test');
		expect(result.body.demoMain).toBe(true);
	});

	test('POST /import-curriculum with token writes a track file inside the content root', async () => {
		const result = await httpCall('POST', '/import-curriculum', {
			origin: 'http://localhost:5173',
			token,
			body: { files: { 'demo-track/track.json': '{\"id\":\"demo-track\"}\n' } },
		});
		expect(result.status).toBe(200);
		expect(result.body.written).toEqual(['demo-track/track.json']);
		expect(result.body.rejected).toEqual([]);
		const written = await readFile(join(contentRoot, 'demo-track', 'track.json'), 'utf8');
		expect(written).toBe('{\"id\":\"demo-track\"}\n');
	});

	test('POST /import-curriculum rejects a symlinked target file and leaves the outside file unchanged', async () => {
		const outsidePath = join(tmpRoot, 'outside-target.json');
		await writeFile(outsidePath, 'ORIGINAL\n', 'utf8');
		const linkDir = join(contentRoot, 'evil-track');
		await mkdir(linkDir, { recursive: true });
		await symlink(outsidePath, join(linkDir, 'track.json'));
		const result = await httpCall('POST', '/import-curriculum', {
			origin: 'http://localhost:5173',
			token,
			body: { files: { 'evil-track/track.json': 'PWNED\n' } },
		});
		expect(result.status).toBe(200);
		expect(result.body.written).toEqual([]);
		expect(result.body.rejected).toHaveLength(1);
		expect(result.body.rejected[0].path).toBe('evil-track/track.json');
		expect(result.body.rejected[0].reason).toContain('symlink');
		expect(await readFile(outsidePath, 'utf8')).toBe('ORIGINAL\n');
	});

	test('implicit loopback: Origin http://localhost:5173 is not 403 with empty allowedOrigins', async () => {
		const result = await httpCall('GET', '/health', { origin: 'http://localhost:5173' });
		expect(result.status).toBe(200);
		expect(result.body.ok).toBe(true);
		expect(result.headers['access-control-allow-origin']).toBe('http://localhost:5173');
	});

	test('implicit loopback: Origin http://127.0.0.1:5200 is not 403 with empty allowedOrigins', async () => {
		const result = await httpCall('GET', '/health', { origin: 'http://127.0.0.1:5200' });
		expect(result.status).toBe(200);
		expect(result.body.ok).toBe(true);
		expect(result.headers['access-control-allow-origin']).toBe('http://127.0.0.1:5200');
	});

	test('implicit loopback: Origin http://[::1]:5173 is not 403 with empty allowedOrigins', async () => {
		const result = await httpCall('GET', '/health', { origin: 'http://[::1]:5173' });
		expect(result.status).toBe(200);
		expect(result.headers['access-control-allow-origin']).toBe('http://[::1]:5173');
	});

	test('implicit loopback: remote Origin https://evil.example.com still gets 403', async () => {
		const result = await httpCall('GET', '/health', { origin: 'https://evil.example.com' });
		expect(result.status).toBe(403);
		expect(result.body.error).toBe('origin-not-allowed');
	});

	test('implicit loopback: OPTIONS preflight from http://localhost:5173 gets 204 with CORS origin', async () => {
		const result = await httpCall('OPTIONS', '/run', { origin: 'http://localhost:5173' });
		expect(result.status).toBe(204);
		expect(result.headers['access-control-allow-origin']).toBe('http://localhost:5173');
	});

	test('LAN mode (STEPWISE_COMPANION_HOST=0.0.0.0): implicit loopback allowance is off', async () => {
		const lanPort = 18999;
		const lanBase = 'http://127.0.0.1:' + lanPort;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		let lanProc: any;
		try {
			lanProc = Bun.spawn(['bun', join(repoRoot, 'companion/index.ts')], {
				cwd: repoRoot,
				env: {
					...process.env,
					STEPWISE_COMPANION_CONFIG: configPath,
					STEPWISE_COMPANION_PORT: String(lanPort),
					STEPWISE_COMPANION_HOST: '0.0.0.0',
					STEPWISE_CONTENT_ROOT: contentRoot,
				},
				stdout: 'pipe',
				stderr: 'pipe',
			});
			const deadline = Date.now() + 5000;
			let healthy = false;
			while (Date.now() < deadline) {
				try {
					const probe = await httpCall('GET', '/health', { base: lanBase });
					if (probe.status === 200) { healthy = true; break; }
				} catch { /* companion not up yet */ }
				await Bun.sleep(100);
			}
			expect(healthy).toBe(true);
			const loopbackOrigin = await httpCall('GET', '/health', { base: lanBase, origin: 'http://localhost:5173' });
			expect(loopbackOrigin.status).toBe(403);
			expect(loopbackOrigin.body.error).toBe('origin-not-allowed');
			const noOrigin = await httpCall('GET', '/health', { base: lanBase });
			expect(noOrigin.status).toBe(200);
		} finally {
			if (lanProc) {
				try { lanProc.kill('SIGTERM'); } catch { /* already gone */ }
				await Promise.race([Promise.resolve(lanProc.exited), Bun.sleep(2000)]);
				try { lanProc.kill('SIGKILL'); } catch { /* already gone */ }
				lanProc.exited?.catch?.(() => {});
			}
		}
	});

	test('POST /sync without token gets 401', async () => {
		const result = await httpCall('POST', '/sync', { body: { progress: progressPayload() } });
		expect(result.status).toBe(401);
		expect(result.body.error).toBe('unauthorized');
	});

	test('POST /sync with wrong token gets 401', async () => {
		const result = await httpCall('POST', '/sync', {
			token: 'wrong-token-wrong-token-wrong',
			body: { progress: progressPayload() },
		});
		expect(result.status).toBe(401);
		expect(result.body.error).toBe('unauthorized');
	});

	test('POST /sync from a disallowed Origin gets the generic 403', async () => {
		const result = await httpCall('POST', '/sync', {
			origin: 'https://evil.example',
			token,
			body: { progress: progressPayload() },
		});
		expect(result.status).toBe(403);
		expect(result.body.error).toBe('origin-not-allowed');
		expect(result.headers['access-control-allow-origin']).toBe('https://evil.example');
	});

	test('POST /sync with an invalid body gets 400 and a plain message', async () => {
		const result = await httpCall('POST', '/sync', {
			token,
			body: { progress: { schema: 2, finished: 'nope' } },
		});
		expect(result.status).toBe(400);
		expect(result.body.error).toBe('invalid-progress');
		expect(typeof result.body.message).toBe('string');
		expect(result.body.message).toContain('not a valid progress export');
	});

	test('POST /sync merges into the companion store, reflects Origin, and is idempotent', async () => {
		const syncPath = join(tmpRoot, 'progress-sync.json');
		const payload = progressPayload();
		const first = await httpCall('POST', '/sync', {
			origin: 'http://localhost:5173',
			token,
			body: { progress: payload },
		});
		expect(first.status).toBe(200);
		expect(first.headers['access-control-allow-origin']).toBe('http://localhost:5173');
		expect(first.body.ok).toBe(true);
		expect(first.body.counts).toEqual({ finished: 1, answers: 1 });
		expect(first.body.merged.finished['go/01-hello']).toBeDefined();
		const stored = JSON.parse(await readFile(syncPath, 'utf8'));
		expect(stored.finished['go/01-hello']).toBeDefined();
		expect((await stat(syncPath)).mode & 0o777).toBe(0o600);

		const second = await httpCall('POST', '/sync', {
			origin: 'http://localhost:5173',
			token,
			body: { progress: payload },
		});
		expect(second.status).toBe(200);
		expect(second.body.counts).toEqual({ finished: 1, answers: 1 });
		const storedAgain = JSON.parse(await readFile(syncPath, 'utf8'));
		expect(storedAgain.finished).toEqual(stored.finished);
		expect(storedAgain.answers).toEqual(stored.answers);
	});

	test('POST /sync keeps records from both sides', async () => {
		const base = progressPayload();
		const other: typeof base = {
			...base,
			finished: { 'rust/02-two': base.finished['go/01-hello']! },
			answers: {},
		};
		const result = await httpCall('POST', '/sync', { token, body: { progress: other } });
		expect(result.status).toBe(200);
		expect(result.body.merged.finished['go/01-hello']).toBeDefined();
		expect(result.body.merged.finished['rust/02-two']).toBeDefined();
		expect(result.body.counts).toEqual({ finished: 2, answers: 1 });
	});

	test('POST /sync rejects an oversized body before parsing', async () => {
		const huge = {
			progress: {
				...progressPayload(),
				padding: 'x'.repeat(5 * 1024 * 1024),
			},
		};
		const result = await httpCall('POST', '/sync', { token, body: huge });
		expect(result.status).toBe(413);
		expect(result.body.error).toBe('progress-too-large');
		expect(result.body.message).toBe('Progress file is too large.');
	});

	test('POST /sync concurrent posts keep both records (no lost update)', async () => {
		const syncPath = join(tmpRoot, 'progress-sync.json');
		const base = progressPayload();
		const a = { ...base, finished: { 'go/conc-a': base.finished['go/01-hello']! }, answers: {} };
		const b = { ...base, finished: { 'go/conc-b': base.finished['go/01-hello']! }, answers: {} };
		const [first, second] = await Promise.all([
			httpCall('POST', '/sync', { token, body: { progress: a } }),
			httpCall('POST', '/sync', { token, body: { progress: b } }),
		]);
		expect(first.status).toBe(200);
		expect(second.status).toBe(200);
		const stored = JSON.parse(await readFile(syncPath, 'utf8'));
		expect(stored.finished['go/conc-a']).toBeDefined();
		expect(stored.finished['go/conc-b']).toBeDefined();
	});

	test('POST /sync backs up a corrupt store to .bak and starts empty', async () => {
		const syncPath = join(tmpRoot, 'progress-sync.json');
		await writeFile(syncPath, 'this is not a progress export', 'utf8');
		const result = await httpCall('POST', '/sync', { token, body: { progress: progressPayload() } });
		expect(result.status).toBe(200);
		expect(result.body.counts).toEqual({ finished: 1, answers: 1 });
		expect(await readFile(syncPath + '.bak', 'utf8')).toBe('this is not a progress export');
		const stored = JSON.parse(await readFile(syncPath, 'utf8'));
		expect(Object.keys(stored.finished)).toEqual(['go/01-hello']);
	});

	test('POST /sync write failure gets a generic 500 with no path in the body', async () => {
		const syncPath = join(tmpRoot, 'progress-sync.json');
		await rm(syncPath, { force: true });
		await mkdir(syncPath);
		try {
			const result = await httpCall('POST', '/sync', { token, body: { progress: progressPayload() } });
			expect(result.status).toBe(500);
			expect(result.body.error).toBe('sync-failed');
			expect(result.body.message).toBe('Could not save synced progress.');
			expect(result.text).not.toContain(tmpRoot);
			expect(result.text).not.toContain(configPath);
			expect(result.text).not.toContain(syncPath);
		} finally {
			await rm(syncPath, { recursive: true, force: true });
		}
	});

	test('POST /delete-track without token gets 401', async () => {
		const result = await httpCall('POST', '/delete-track', { body: { track: 'demo-track' } });
		expect(result.status).toBe(401);
	});

	test('POST /delete-track removes only the named track folder', async () => {
		const doomed = join(contentRoot, 'deleteme');
		const kept = join(contentRoot, 'keepme');
		await mkdir(join(doomed, 'modules', '01-basics', 'lessons'), { recursive: true });
		await writeFile(join(doomed, 'track.json'), '{"id":"deleteme"}\n', 'utf8');
		await mkdir(kept, { recursive: true });
		await writeFile(join(kept, 'track.json'), '{"id":"keepme"}\n', 'utf8');
		const result = await httpCall('POST', '/delete-track', {
			origin: 'http://localhost:5173',
			token,
			body: { track: 'deleteme' },
		});
		expect(result.status).toBe(200);
		expect(result.body).toEqual({ ok: true, deleted: 'deleteme' });
		await expect(stat(doomed)).rejects.toThrow();
		expect(await readFile(join(kept, 'track.json'), 'utf8')).toBe('{"id":"keepme"}\n');
	});

	test('POST /delete-track rejects traversal and symlink escapes', async () => {
		const outside = join(tmpRoot, 'outside-delete-track');
		await mkdir(outside, { recursive: true });
		await writeFile(join(outside, 'track.json'), '{"id":"outside"}\n', 'utf8');
		await symlink(outside, join(contentRoot, 'linked-track'));
		for (const track of ['../outside-delete-track', 'linked-track', '../outside-delete-track/', '.']) {
			const result = await httpCall('POST', '/delete-track', { token, body: { track } });
			expect(result.status).toBe(400);
			expect(await readFile(join(outside, 'track.json'), 'utf8')).toBe('{"id":"outside"}\n');
		}
	});

	test('POST /delete-track returns 404 for a missing track', async () => {
		const result = await httpCall('POST', '/delete-track', { token, body: { track: 'never-existed' } });
		expect(result.status).toBe(404);
		expect(result.body.error).toBe('not-found');
	});

	test('GET /nope gets 404', async () => {
		const result = await httpCall('GET', '/nope');
		expect(result.status).toBe(404);
	});

	test('pair-verify auto-allows a new prod origin when allowedOrigins is empty on loopback bind', async () => {
		const isoConfig = join(tmpRoot, 'pair-auto-config.json');
		const iso = await startIsolatedCompanion(19001, isoConfig, []);
		try {
			const before = await httpCall('GET', '/health', { base: iso.base, origin: 'https://prod.example.com' });
			expect(before.status).toBe(403);
			const result = await httpCall('POST', '/pair-verify', {
				base: iso.base,
				origin: 'https://prod.example.com',
				token,
				body: {},
			});
			expect(result.status).toBe(200);
			expect(result.body.ok).toBe(true);
			expect(result.headers['access-control-allow-origin']).toBe('https://prod.example.com');
			const health = await httpCall('GET', '/health', { base: iso.base, origin: 'https://prod.example.com' });
			expect(health.status).toBe(200);
			const persisted = JSON.parse(await readFile(isoConfig, 'utf8'));
			expect(persisted.allowedOrigins).toContain('https://prod.example.com');
			expect(persisted.token).toBe(token);
			expect((await stat(isoConfig)).mode & 0o777).toBe(0o600);
		} finally {
			await stopCompanion(iso.proc);
		}
	});

	test('pair-verify with wrong token from a new origin gets 401 and does not allow the origin', async () => {
		const isoConfig = join(tmpRoot, 'pair-wrong-config.json');
		const iso = await startIsolatedCompanion(19002, isoConfig, []);
		try {
			const result = await httpCall('POST', '/pair-verify', {
				base: iso.base,
				origin: 'https://wrong.example.com',
				token: 'wrong-token-wrong-token-wrong',
				body: {},
			});
			expect(result.status).toBe(401);
			expect(result.body.error).toBe('unauthorized');
			const health = await httpCall('GET', '/health', { base: iso.base, origin: 'https://wrong.example.com' });
			expect(health.status).toBe(403);
			const persisted = JSON.parse(await readFile(isoConfig, 'utf8'));
			expect(persisted.allowedOrigins).toEqual([]);
		} finally {
			await stopCompanion(iso.proc);
		}
	});

	test('pair-verify auto-adds an origin for an explicit allowlist config without enabling implicit loopback', async () => {
		const isoConfig = join(tmpRoot, 'pair-explicit-config.json');
		const iso = await startIsolatedCompanion(19003, isoConfig, ['https://allowed.example']);
		try {
			const result = await httpCall('POST', '/pair-verify', {
				base: iso.base,
				origin: 'https://new-prod.example',
				token,
				body: {},
			});
			expect(result.status).toBe(200);
			expect(result.body.ok).toBe(true);
			const health = await httpCall('GET', '/health', { base: iso.base, origin: 'https://new-prod.example' });
			expect(health.status).toBe(200);
			const persisted = JSON.parse(await readFile(isoConfig, 'utf8'));
			expect(persisted.allowedOrigins).toEqual(['https://allowed.example', 'https://new-prod.example']);
			expect(persisted.autoAllowPairedOrigins).not.toBe(true);
		} finally {
			await stopCompanion(iso.proc);
		}
		const restarted = await startIsolatedCompanion(19003, isoConfig, [], { preserveConfig: true });
		try {
			const localhostAfterRestart = await httpCall('GET', '/health', { base: restarted.base, origin: 'http://localhost:5173' });
			expect(localhostAfterRestart.status).toBe(403);
			const healthAfterRestart = await httpCall('GET', '/health', { base: restarted.base, origin: 'https://new-prod.example' });
			expect(healthAfterRestart.status).toBe(200);
		} finally {
			await stopCompanion(restarted.proc);
		}
	});

	test('pair-verify auto-add keeps implicit loopback and auto-adds more origins, including after restart', async () => {
		const isoConfig = join(tmpRoot, 'pair-multi-config.json');
		const iso = await startIsolatedCompanion(19004, isoConfig, []);
		try {
			const pairA = await httpCall('POST', '/pair-verify', {
				base: iso.base,
				origin: 'https://prod-a.example',
				token,
				body: {},
			});
			expect(pairA.status).toBe(200);
			const healthA = await httpCall('GET', '/health', { base: iso.base, origin: 'https://prod-a.example' });
			expect(healthA.status).toBe(200);
			const pairB = await httpCall('POST', '/pair-verify', {
				base: iso.base,
				origin: 'https://prod-b.example',
				token,
				body: {},
			});
			expect(pairB.status).toBe(200);
			const healthB = await httpCall('GET', '/health', { base: iso.base, origin: 'https://prod-b.example' });
			expect(healthB.status).toBe(200);
			const localhost = await httpCall('GET', '/health', { base: iso.base, origin: 'http://localhost:5173' });
			expect(localhost.status).toBe(200);
			const persisted = JSON.parse(await readFile(isoConfig, 'utf8'));
			expect(persisted.allowedOrigins).toEqual(['https://prod-a.example', 'https://prod-b.example']);
			expect(persisted.autoAllowPairedOrigins).toBe(true);
		} finally {
			await stopCompanion(iso.proc);
		}
		const restarted = await startIsolatedCompanion(19004, isoConfig, [], { preserveConfig: true });
		try {
			const localhostAfterRestart = await httpCall('GET', '/health', { base: restarted.base, origin: 'http://localhost:5173' });
			expect(localhostAfterRestart.status).toBe(200);
			const pairC = await httpCall('POST', '/pair-verify', {
				base: restarted.base,
				origin: 'https://prod-c.example',
				token,
				body: {},
			});
			expect(pairC.status).toBe(200);
			const healthC = await httpCall('GET', '/health', { base: restarted.base, origin: 'https://prod-c.example' });
			expect(healthC.status).toBe(200);
			const persistedAfterRestart = JSON.parse(await readFile(isoConfig, 'utf8'));
			expect(persistedAfterRestart.allowedOrigins).toContain('https://prod-c.example');
			expect(persistedAfterRestart.autoAllowPairedOrigins).toBe(true);
		} finally {
			await stopCompanion(restarted.proc);
		}
	});

	test('pair-verify auto-allows a prod origin on LAN bind while implicit loopback stays off', async () => {
		const isoConfig = join(tmpRoot, 'pair-lan-config.json');
		const iso = await startIsolatedCompanion(19005, isoConfig, [], {
			env: { STEPWISE_COMPANION_HOST: '0.0.0.0' },
		});
		try {
			const localhostBefore = await httpCall('GET', '/health', { base: iso.base, origin: 'http://localhost:5173' });
			expect(localhostBefore.status).toBe(403);
			expect(localhostBefore.body.error).toBe('origin-not-allowed');
			const result = await httpCall('POST', '/pair-verify', {
				base: iso.base,
				origin: 'https://prod.example',
				token,
				body: {},
			});
			expect(result.status).toBe(200);
			expect(result.body.ok).toBe(true);
			const health = await httpCall('GET', '/health', { base: iso.base, origin: 'https://prod.example' });
			expect(health.status).toBe(200);
			expect(health.headers['access-control-allow-origin']).toBe('https://prod.example');
			const localhostAfter = await httpCall('GET', '/health', { base: iso.base, origin: 'http://localhost:5173' });
			expect(localhostAfter.status).toBe(403);
			const persisted = JSON.parse(await readFile(isoConfig, 'utf8'));
			expect(persisted.allowedOrigins).toContain('https://prod.example');
			expect(persisted.autoAllowPairedOrigins).toBe(true);
		} finally {
			await stopCompanion(iso.proc);
		}
	});

	test('OPTIONS preflight and error responses reflect ACAO for unallowed origins (browser-readable errors)', async () => {
		const isoConfig = join(tmpRoot, 'pair-cors-config.json');
		const iso = await startIsolatedCompanion(19006, isoConfig, []);
		try {
			const preflight = await httpCall('OPTIONS', '/pair-verify', { base: iso.base, origin: 'https://new-prod.example' });
			expect(preflight.status).toBe(204);
			expect(preflight.headers['access-control-allow-origin']).toBe('https://new-prod.example');
			expect(preflight.headers['access-control-allow-private-network']).toBe('true');
			expect(preflight.headers['access-control-allow-methods']).toContain('POST');
			expect(preflight.headers['access-control-allow-headers']).toContain('x-stepwise-token');
			const health = await httpCall('GET', '/health', { base: iso.base, origin: 'https://new-prod.example' });
			expect(health.status).toBe(403);
			expect(health.body.error).toBe('origin-not-allowed');
			expect(health.headers['access-control-allow-origin']).toBe('https://new-prod.example');
			expect(health.headers.vary).toBe('Origin');
			const wrongToken = await httpCall('POST', '/pair-verify', {
				base: iso.base,
				origin: 'https://new-prod.example',
				token: 'wrong-token-wrong-token-wrong',
				body: {},
			});
			expect(wrongToken.status).toBe(401);
			expect(wrongToken.headers['access-control-allow-origin']).toBe('https://new-prod.example');
			const healthAfter = await httpCall('GET', '/health', { base: iso.base, origin: 'https://new-prod.example' });
			expect(healthAfter.status).toBe(403);
		} finally {
			await stopCompanion(iso.proc);
		}
	});

	test('pair-verify records devices, GET /devices lists them most-recent-first, and they survive a restart', async () => {
		const devicesDir = join(tmpRoot, 'devices-case');
		await mkdir(devicesDir, { recursive: true });
		const isoConfig = join(devicesDir, 'companion.json');
		const iso = await startIsolatedCompanion(19007, isoConfig, []);
		const iphoneUA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
		const desktopUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
		let mobileId = '';
		try {
			const pairedMobile = await httpCall('POST', '/pair-verify', {
				base: iso.base,
				origin: 'https://prod.example',
				token,
				userAgent: iphoneUA,
				body: {},
			});
			expect(pairedMobile.status).toBe(200);
			const afterMobile = await httpCall('GET', '/devices', { base: iso.base, origin: 'https://prod.example', token });
			expect(afterMobile.status).toBe(200);
			expect(afterMobile.body.devices).toHaveLength(1);
			expect(afterMobile.body.devices[0]).toMatchObject({
				origin: 'https://prod.example',
				kind: 'mobile',
				label: 'Phone · prod.example',
				userAgent: iphoneUA,
			});
			expect(typeof afterMobile.body.devices[0].id).toBe('string');
			expect(afterMobile.body.devices[0].id.length).toBe(16);
			mobileId = afterMobile.body.devices[0].id;
			expect(typeof afterMobile.body.devices[0].firstSeen).toBe('number');
			expect(afterMobile.body.devices[0].lastSeen).toBeGreaterThanOrEqual(afterMobile.body.devices[0].firstSeen);

			const pairedAgain = await httpCall('POST', '/pair-verify', {
				base: iso.base,
				origin: 'https://prod.example',
				token,
				userAgent: iphoneUA,
				body: {},
			});
			expect(pairedAgain.status).toBe(200);
			const afterAgain = await httpCall('GET', '/devices', { base: iso.base, origin: 'https://prod.example', token });
			expect(afterAgain.status).toBe(200);
			expect(afterAgain.body.devices).toHaveLength(1);
			expect(afterAgain.body.devices[0].id).toBe(mobileId);

			const devicesPath = join(devicesDir, 'devices.json');
			const storedDevices = JSON.parse(await readFile(devicesPath, 'utf8'));
			expect(Array.isArray(storedDevices)).toBe(true);
			expect(storedDevices).toHaveLength(1);
			expect(storedDevices[0].id).toBe(mobileId);
			expect((await stat(devicesPath)).mode & 0o777).toBe(0o600);

			const wrongToken = await httpCall('GET', '/devices', {
				base: iso.base,
				origin: 'https://prod.example',
				token: 'wrong-token-wrong-token-wrong',
			});
			expect(wrongToken.status).toBe(401);
			expect(wrongToken.body.error).toBe('unauthorized');
			const unallowed = await httpCall('GET', '/devices', { base: iso.base, origin: 'https://evil.example', token });
			expect(unallowed.status).toBe(403);
			expect(unallowed.body.error).toBe('origin-not-allowed');
			expect(unallowed.headers['access-control-allow-origin']).toBe('https://evil.example');

			await Bun.sleep(10);
			const pairedDesktop = await httpCall('POST', '/pair-verify', {
				base: iso.base,
				origin: 'https://desktop.example',
				token,
				userAgent: desktopUA,
				body: {},
			});
			expect(pairedDesktop.status).toBe(200);
			const afterDesktop = await httpCall('GET', '/devices', { base: iso.base, origin: 'https://desktop.example', token });
			expect(afterDesktop.status).toBe(200);
			expect(afterDesktop.body.devices).toHaveLength(2);
			expect(afterDesktop.body.devices[0]).toMatchObject({
				origin: 'https://desktop.example',
				kind: 'desktop',
				label: 'Computer · desktop.example',
				userAgent: desktopUA,
			});
			expect(afterDesktop.body.devices[1].id).toBe(mobileId);
		} finally {
			await stopCompanion(iso.proc);
		}
		const restarted = await startIsolatedCompanion(19007, isoConfig, [], { preserveConfig: true });
		try {
			const afterRestart = await httpCall('GET', '/devices', { base: restarted.base, origin: 'https://prod.example', token });
			expect(afterRestart.status).toBe(200);
			expect(afterRestart.body.devices).toHaveLength(2);
			expect(afterRestart.body.devices[0].kind).toBe('desktop');
			expect(afterRestart.body.devices[1].id).toBe(mobileId);
			expect(afterRestart.body.devices[1].label).toBe('Phone · prod.example');
		} finally {
			await stopCompanion(restarted.proc);
		}
	});
});

describe('companion content endpoints', () => {
	test('catalog and file enforce gates, list seeded files, and refuse escapes and oversized files', async () => {
		const isoDir = join(tmpRoot, 'content-hub');
		const isoContentRoot = join(isoDir, 'content');
		const lessonsDir = join(isoContentRoot, 'demo-track', 'modules', '01-basics', 'lessons');
		await mkdir(lessonsDir, { recursive: true });
		const trackText = '{"id":"demo-track","title":"Demo"}\n';
		const moduleText = '{"id":"01-basics","title":"Basics"}\n';
		const lessonText = '{"id":"01-hello","title":"Hello"}\n';
		const readmeText = '# Demo\n';
		const hugeText = 'x'.repeat(1024 * 1024 + 1);
		await writeFile(join(isoContentRoot, 'demo-track', 'track.json'), trackText);
		await writeFile(join(isoContentRoot, 'demo-track', 'README.md'), readmeText);
		await writeFile(join(isoContentRoot, 'demo-track', 'notes.txt'), 'ignored');
		await writeFile(join(isoContentRoot, 'demo-track', 'modules', '01-basics', 'module.json'), moduleText);
		await writeFile(join(lessonsDir, '01-hello.json'), lessonText);
		await writeFile(join(lessonsDir, '02-huge.json'), hugeText);
		const outside = join(isoDir, 'outside.json');
		await writeFile(outside, 'SECRET\n');
		await mkdir(join(isoContentRoot, 'linked-track'), { recursive: true });
		await symlink(outside, join(isoContentRoot, 'linked-track', 'track.json'));
		await mkdir(join(isoContentRoot, 'internal-track'), { recursive: true });
		await writeFile(join(isoContentRoot, 'internal-track', 'track.json'), trackText);
		await symlink(join(isoContentRoot, 'internal-track'), join(isoContentRoot, 'linked-internal-track'));
		await mkdir(join(isoDir, 'outside-track'), { recursive: true });
		await writeFile(join(isoDir, 'outside-track', 'track.json'), 'OUTSIDE\n');
		await symlink(join(isoDir, 'outside-track'), join(isoContentRoot, 'linked-outside-track'));
		const isoConfig = join(isoDir, 'companion.json');
		const iso = await startIsolatedCompanion(19008, isoConfig, [], {
			env: { STEPWISE_CONTENT_ROOT: isoContentRoot },
		});
		try {
			const noTokenCatalog = await httpCall('GET', '/content/catalog', { base: iso.base });
			expect(noTokenCatalog.status).toBe(401);
			expect(noTokenCatalog.body.error).toBe('unauthorized');
			const noTokenFile = await httpCall('GET', '/content/file?path=demo-track/track.json', { base: iso.base });
			expect(noTokenFile.status).toBe(401);
			const badOrigin = await httpCall('GET', '/content/catalog', {
				base: iso.base,
				origin: 'https://evil.example',
				token,
			});
			expect(badOrigin.status).toBe(403);
			expect(badOrigin.body.error).toBe('origin-not-allowed');

			const catalog = await httpCall('GET', '/content/catalog', {
				base: iso.base,
				origin: 'http://localhost:5173',
				token,
			});
			expect(catalog.status).toBe(200);
			expect(catalog.headers['access-control-allow-origin']).toBe('http://localhost:5173');
			expect(Array.isArray(catalog.body.files)).toBe(true);
			const paths = catalog.body.files.map((f: { path: string }) => f.path);
			expect(paths).toEqual([...paths].sort());
			expect(paths).toEqual([
				'demo-track/README.md',
				'demo-track/modules/01-basics/lessons/01-hello.json',
				'demo-track/modules/01-basics/module.json',
				'demo-track/track.json',
				'internal-track/track.json',
				'linked-internal-track/track.json',
			]);
			const trackEntry = catalog.body.files.find((f: { path: string }) => f.path === 'demo-track/track.json');
			const trackStat = await stat(join(isoContentRoot, 'demo-track', 'track.json'));
			expect(trackEntry.size).toBe(trackStat.size);
			expect(trackEntry.mtimeMs).toBe(trackStat.mtimeMs);

			const file = await httpCall('GET', '/content/file?path=demo-track%2Fmodules%2F01-basics%2Flessons%2F01-hello.json', {
				base: iso.base,
				token,
			});
			expect(file.status).toBe(200);
			expect(file.body).toEqual({
				path: 'demo-track/modules/01-basics/lessons/01-hello.json',
				text: lessonText,
				size: Buffer.byteLength(lessonText),
				mtimeMs: (await stat(join(lessonsDir, '01-hello.json'))).mtimeMs,
			});

			for (const bad of [
				'../outside.json',
				'/etc/passwd',
				'demo-track/notes.txt',
				'linked-track/track.json',
				'UPPER/track.json',
				'demo-track/../demo-track/track.json',
			]) {
				const rejected = await httpCall('GET', '/content/file?path=' + encodeURIComponent(bad), {
					base: iso.base,
					token,
				});
				expect(rejected.status).toBe(400);
				expect(rejected.body.error).toBe('invalid-path');
			}
			const absent = await httpCall('GET', '/content/file?path=never-track%2Ftrack.json', { base: iso.base, token });
			expect(absent.status).toBe(404);
			expect(absent.body.error).toBe('not-found');

			const oversized = await httpCall('GET', '/content/file?path=demo-track%2Fmodules%2F01-basics%2Flessons%2F02-huge.json', {
				base: iso.base,
				token,
			});
			expect(oversized.status).toBe(413);
			expect(oversized.body.error).toBe('file-too-large');

			await rm(isoContentRoot, { recursive: true, force: true });
			const empty = await httpCall('GET', '/content/catalog', { base: iso.base, token });
			expect(empty.status).toBe(200);
			expect(empty.body).toEqual({ files: [] });
		} finally {
			await stopCompanion(iso.proc);
		}
	});
});

import type { ProfileName, RunResult } from './profiles';

export const COMPANION_TOKEN_KEY = 'stepwise-companion-token';
export const COMPANION_PORT_KEY = 'stepwise-companion-port';
const DEFAULT_COMPANION_PORT = '18923';

export type RunnerVia = 'companion' | 'server';

export function runProfileForLang(lang: string): ProfileName | null {
	const lower = lang.toLowerCase();
	if (lower.startsWith('go')) return 'go-run';
	if (lower.startsWith('rust')) return 'rust-run';
	if (lower.startsWith('dart')) return 'dart-run';
	if (lower.startsWith('python')) return 'python-run';
	return null;
}

export function testProfileFor(runProfile: ProfileName | null): ProfileName | null {
	if (runProfile === 'dart-run') return 'dart-test';
	if (runProfile === 'go-run') return 'go-test';
	if (runProfile === 'rust-run') return 'rust-test';
	if (runProfile === 'python-run') return 'python-test';
	return null;
}

export function encodeRunnerCode(code: string): string {
	return btoa(unescape(encodeURIComponent(code)));
}

export function getCompanionToken(): string | null {
	if (typeof localStorage === 'undefined') return null;
	const token = localStorage.getItem(COMPANION_TOKEN_KEY);
	return token && token.length > 0 ? token : null;
}

export function saveCompanionToken(token: string): void {
	if (typeof localStorage === 'undefined') return;
	const trimmed = token.trim();
	if (trimmed.length === 0) localStorage.removeItem(COMPANION_TOKEN_KEY);
	else localStorage.setItem(COMPANION_TOKEN_KEY, trimmed);
}

export function getCompanionPort(): string {
	if (typeof localStorage === 'undefined') return DEFAULT_COMPANION_PORT;
	const port = localStorage.getItem(COMPANION_PORT_KEY);
	if (port && /^\d+$/.test(port)) {
		const value = Number.parseInt(port, 10);
		if (value >= 1 && value <= 65535) return String(value);
	}
	return DEFAULT_COMPANION_PORT;
}

export function saveCompanionPort(port: string | number): void {
	if (typeof localStorage === 'undefined') return;
	const trimmed = String(port).trim();
	if (/^\d+$/.test(trimmed)) {
		const value = Number.parseInt(trimmed, 10);
		if (value >= 1 && value <= 65535) {
			localStorage.setItem(COMPANION_PORT_KEY, String(value));
			return;
		}
	}
	localStorage.removeItem(COMPANION_PORT_KEY);
}

export function companionBaseUrl(): string {
	return 'http://127.0.0.1:' + getCompanionPort();
}

export type CompanionHealthResult =
	| { kind: 'ok'; ok: true; profiles: string[] }
	| { kind: 'origin-not-allowed'; ok: false; origin: string; configPath: string | null; message: string }
	| { kind: 'unreachable'; ok: false };

export async function companionHealth(): Promise<CompanionHealthResult> {
	try {
		const response = await fetch(companionBaseUrl() + '/health');
		if (!response.ok) {
			if (response.status === 403) {
				try {
					const body = (await response.json()) as {
						error?: string;
						message?: string;
						origin?: string;
						configPath?: string;
					};
					const message = typeof body.message === 'string' ? body.message : '';
					let origin = typeof body.origin === 'string' ? body.origin : '';
					let configPath: string | null = typeof body.configPath === 'string' ? body.configPath : null;
					if (!origin || !configPath) {
						const match = message.match(/^Origin (.+?) is not in allowedOrigins in (.+)$/);
						if (match) {
							origin = origin || match[1];
							configPath = configPath ?? match[2];
						}
					}
					if (body.error === 'origin-not-allowed' || message.includes('not in allowedOrigins')) {
						return { kind: 'origin-not-allowed', ok: false, origin, configPath, message };
					}
				} catch {
					// fall through to unreachable
				}
			}
			return { kind: 'unreachable', ok: false };
		}
		const data = (await response.json()) as { ok: boolean; profiles: string[] };
		return { kind: 'ok', ok: true, profiles: data.profiles ?? [] };
	} catch {
		return { kind: 'unreachable', ok: false };
	}
}

export type CompanionVerifyResult =
	| { kind: 'ok'; ok: true; profiles: string[] }
	| { kind: 'unauthorized'; ok: false }
	| { kind: 'no-token'; ok: false }
	| { kind: 'origin-not-allowed'; ok: false; origin: string; configPath: string | null; message: string }
	| { kind: 'outdated'; ok: false }
	| { kind: 'unreachable'; ok: false };

export type PairVerifyClassification = 'ok' | 'unauthorized' | 'origin-not-allowed' | 'outdated';

export function classifyPairVerifyStatus(status: number): PairVerifyClassification {
	if (status === 200) return 'ok';
	if (status === 401) return 'unauthorized';
	if (status === 403) return 'origin-not-allowed';
	return 'outdated';
}

export async function verifyCompanionToken(
	token: string | null = getCompanionToken(),
	port?: string | number,
): Promise<CompanionVerifyResult> {
	const value = typeof token === 'string' ? token.trim() : '';
	if (value.length === 0) return { kind: 'no-token', ok: false };
	const base = port === undefined || port === null || String(port).trim().length === 0 ? companionBaseUrl() : 'http://127.0.0.1:' + String(port).trim();
	try {
		const response = await fetch(base + '/pair-verify', {
			method: 'POST',
			headers: { 'x-stepwise-token': value },
		});
		const classification = classifyPairVerifyStatus(response.status);
		if (classification === 'ok') {
			const data = (await response.json()) as { ok: boolean; profiles: string[] };
			if (data.ok) return { kind: 'ok', ok: true, profiles: data.profiles ?? [] };
			return { kind: 'unauthorized', ok: false };
		}
		if (classification === 'unauthorized') return { kind: 'unauthorized', ok: false };
		if (classification === 'origin-not-allowed') {
			let message = '';
			let origin = '';
			let configPath: string | null = null;
			try {
				const body = (await response.json()) as { message?: string; origin?: string; configPath?: string };
				message = typeof body.message === 'string' ? body.message : '';
				origin = typeof body.origin === 'string' ? body.origin : '';
				configPath = typeof body.configPath === 'string' ? body.configPath : null;
				if (!origin || !configPath) {
					const match = message.match(/^Origin (.+?) is not in allowedOrigins in (.+)$/);
					if (match) {
						origin = origin || match[1];
						configPath = configPath ?? match[2];
					}
				}
			} catch {
				// Best-effort fields only; a 403 still maps to the origin kind.
			}
			return { kind: 'origin-not-allowed', ok: false, origin, configPath, message };
		}
		return { kind: 'outdated', ok: false };
	} catch {
		// Network throw: truly no response arrived.
		return { kind: 'unreachable', ok: false };
	}
}

/**
 * Try the loopback companion first. Returns null when no token is stored or
 * the companion does not answer (network failure falls through to the
 * server remote form in the caller).
 */
export interface CompanionRunExtras {
	files?: Record<string, string>;
	argv?: string[];
	stdin?: string;
}

export async function tryCompanionRun(
	profile: ProfileName | null,
	code: string,
	testFiles?: Record<string, string>,
	extras?: CompanionRunExtras,
): Promise<RunResult | null> {
	if (!profile) return null;
	const token = getCompanionToken();
	if (!token) return null;
	try {
		const response = await fetch(companionBaseUrl() + '/run', {
			method: 'POST',
			headers: { 'content-type': 'application/json', 'x-stepwise-token': token },
			body: JSON.stringify({
				profile,
				code,
				...(testFiles ? { testFiles } : {}),
				...(extras?.files ? { files: extras.files } : {}),
				...(extras?.argv ? { argv: extras.argv } : {}),
				...(extras?.stdin !== undefined ? { stdin: extras.stdin } : {}),
			}),
		});
		if (!response.ok) return null;
		return (await response.json()) as RunResult;
	} catch {
		return null;
	}
}

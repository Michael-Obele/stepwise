import type { ProfileName, RunResult } from './profiles';

export const COMPANION_TOKEN_KEY = 'stepwise-companion-token';
export const COMPANION_PORT_KEY = 'stepwise-companion-port';
export const COMPANION_HOST_KEY = 'stepwise-companion-host';
const DEFAULT_COMPANION_PORT = '18923';
const DEFAULT_COMPANION_HOST = '127.0.0.1';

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

export interface PairPayload {
	t: string;
	a: string[];
}

export function encodePairPayload(payload: PairPayload): string {
	const bytes = new TextEncoder().encode(JSON.stringify(payload));
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function decodePairPayload(text: string): PairPayload | null {
	try {
		const base64 = text.replaceAll('-', '+').replaceAll('_', '/');
		const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
		const binary = atob(padded);
		const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
		const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { t?: unknown; a?: unknown } | null;
		if (typeof parsed !== 'object' || parsed === null) return null;
		if (typeof parsed.t !== 'string' || parsed.t.length === 0) return null;
		if (!Array.isArray(parsed.a)) return null;
		const a = parsed.a.filter((value): value is string => typeof value === 'string');
		if (a.length === 0) return null;
		return { t: parsed.t, a };
	} catch {
		return null;
	}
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

export interface CompanionAddressParts {
	/** Normalized host. An https origin keeps its scheme and port here. */
	host: string;
	/** Port written in an http origin, for the port field. */
	port?: string;
}

/**
 * Split a companion address typed by the user into its normalized host and,
 * for an http origin, the port written in the address.
 * Two forms are accepted:
 * - A bare IPv4 address or hostname, for the legacy http companion
 *   (no scheme, path, port (':'), spaces, or credentials ('@')).
 * - An http:// or https:// origin with a valid hostname and an optional
 *   port, and no path, query, hash, credentials, or spaces. One trailing
 *   root slash is allowed. An http origin yields its bare host plus the
 *   port for the port field. An https origin is kept whole as a canonical
 *   'https://host[:port]' string, for a tunnel that fronts the companion.
 * Empty input means the loopback default. Returns null when invalid.
 */
export function splitCompanionAddress(input: string): CompanionAddressParts | null {
	if (typeof input !== 'string') return null;
	const trimmed = input.trim();
	if (trimmed.length === 0) return { host: DEFAULT_COMPANION_HOST };
	if (/\s/.test(trimmed)) return null;
	const schemeMatch = /^(https?):\/\//i.exec(trimmed);
	if (schemeMatch) {
		const scheme = schemeMatch[1].toLowerCase();
		let rest = trimmed.slice(schemeMatch[0].length);
		// "https://host/" is the same origin as "https://host". Only one root
		// slash is trimmed; anything after it is still a path and is rejected.
		if (rest.endsWith('/') && !rest.slice(0, -1).includes('/')) rest = rest.slice(0, -1);
		if (/[\/?#@\\]/.test(rest)) return null;
		const colon = rest.indexOf(':');
		const rawHost = colon === -1 ? rest : rest.slice(0, colon);
		const rawPort = colon === -1 ? null : rest.slice(colon + 1);
		if (rawHost.length === 0) return null;
		let port: string | undefined;
		if (rawPort !== null) {
			if (!/^\d+$/.test(rawPort)) return null;
			const value = Number.parseInt(rawPort, 10);
			if (!(value >= 1 && value <= 65535)) return null;
			port = String(value);
		}
		const host = normalizeCompanionHost(rawHost);
		if (host === null) return null;
		if (scheme === 'http') return port === undefined ? { host } : { host, port };
		return { host: 'https://' + host.toLowerCase() + (port ? ':' + port : '') };
	}
	if (trimmed.includes('://')) return null;
	if (/[:/@?#\\[\]]/.test(trimmed)) return null;
	if (trimmed.length > 253) return null;
	const labels = trimmed.split('.');
	for (const label of labels) {
		if (label.length === 0 || label.length > 63) return null;
		if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label)) return null;
	}
	if (labels.every((label) => /^\d+$/.test(label))) {
		if (labels.length !== 4) return null;
		for (const label of labels) {
			const value = Number.parseInt(label, 10);
			if (!Number.isInteger(value) || value < 0 || value > 255) return null;
		}
	}
	return { host: trimmed };
}

/** Normalize a companion address to the host string used in storage and URLs. */
export function normalizeCompanionHost(input: string): string | null {
	return splitCompanionAddress(input)?.host ?? null;
}

/**
 * True when a hostname is a private LAN address on the user's own network:
 * 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12 (172.16-172.31), or a name
 * ending in ".local". Empty or non-string input is not a private LAN host.
 */
export function isPrivateLanHost(hostname: string): boolean {
	if (typeof hostname !== 'string') return false;
	const trimmed = hostname.trim().toLowerCase();
	if (trimmed.length === 0) return false;
	if (trimmed.endsWith('.local') && trimmed.length > '.local'.length) return true;
	const labels = trimmed.split('.');
	if (labels.length !== 4 || !labels.every((label) => /^\d+$/.test(label))) return false;
	const octets = labels.map((label) => Number.parseInt(label, 10));
	if (octets.some((octet) => octet > 255)) return false;
	const [first, second] = octets;
	if (first === 192 && second === 168) return true;
	if (first === 10) return true;
	if (first === 172 && second >= 16 && second <= 31) return true;
	return false;
}

export function companionAddressSpace(baseUrl: string): 'loopback' | 'local' | undefined {
	let hostname: string;
	try {
		hostname = new URL(baseUrl).hostname;
	} catch {
		return undefined;
	}
	const host = hostname.toLowerCase();
	const unbracketed = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
	if (unbracketed === 'localhost' || unbracketed === '::1') return 'loopback';
	const labels = unbracketed.split('.');
	if (
		labels.length === 4 &&
		labels[0] === '127' &&
		labels.every((label) => /^\d+$/.test(label) && Number.parseInt(label, 10) <= 255)
	) {
		return 'loopback';
	}
	if (isPrivateLanHost(unbracketed)) return 'local';
	return undefined;
}

export async function companionFetch(url: string, init?: RequestInit): Promise<Response> {
	const space = companionAddressSpace(url);
	if (!space) return fetch(url, init);
	let request: Request;
	try {
		request = new Request(url, { ...(init ?? {}), targetAddressSpace: space } as RequestInit);
	} catch {
		return fetch(url, init);
	}
	// Engines without Local Network Access drop the member; plain fetch there.
	if ((request as Request & { targetAddressSpace?: string }).targetAddressSpace === undefined) {
		return fetch(url, init);
	}
	return fetch(request);
}

export interface CompanionDevice {
	id: string;
	origin: string;
	kind: 'mobile' | 'tablet' | 'desktop' | 'unknown';
	label: string;
	userAgent: string;
	firstSeen: number;
	lastSeen: number;
}

export async function fetchCompanionDevices(
	baseUrl: string = companionBaseUrl(),
	token: string | null = getCompanionToken(),
): Promise<CompanionDevice[] | null> {
	const trimmedToken = token?.trim() ?? '';
	if (trimmedToken.length === 0) return null;
	try {
		const response = await companionFetch(stripTrailingSlashes(baseUrl) + '/devices', {
			headers: { 'x-stepwise-token': trimmedToken },
			signal: AbortSignal.timeout(8000),
		});
		if (!response.ok) return null;
		const body = (await response.json()) as { devices?: unknown };
		if (!Array.isArray(body?.devices)) return null;
		const devices: CompanionDevice[] = [];
		for (const entry of body.devices) {
			if (!entry || typeof entry !== 'object') continue;
			const e = entry as Record<string, unknown>;
			if (typeof e.id !== 'string' || typeof e.label !== 'string' || typeof e.origin !== 'string' || typeof e.lastSeen !== 'number') continue;
			devices.push({
				id: e.id,
				origin: e.origin,
				kind: e.kind === 'mobile' || e.kind === 'tablet' || e.kind === 'desktop' ? e.kind : 'unknown',
				label: e.label,
				userAgent: typeof e.userAgent === 'string' ? e.userAgent : '',
				firstSeen: typeof e.firstSeen === 'number' ? e.firstSeen : e.lastSeen,
				lastSeen: e.lastSeen,
			});
		}
		return devices;
	} catch {
		return null;
	}
}

export function formatDeviceLastSeen(lastSeen: number, now: number = Date.now()): string {
	const seconds = Math.floor(Math.max(0, now - lastSeen) / 1000);
	if (seconds < 60) return 'just now';
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return minutes + 'm ago';
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return hours + 'h ago';
	return Math.floor(hours / 24) + 'd ago';
}

/**
 * Companion host to prefill in pairing for a page served from pageHostname.
 * Loopback page hostnames (localhost, 127.0.0.1, ::1, [::1]) default to
 * 127.0.0.1, and a private LAN page hostname (see isPrivateLanHost)
 * defaults to itself, so a phone that opened the site via this PC's LAN
 * address prefills that address instead of the phone's own loopback.
 * Public hostnames must NOT default to themselves: the companion runs on
 * the user's own PC, not on the deployed site (e.g. opening
 * stepws.netlify.app on a phone does not make Netlify host a companion),
 * so anything else falls back to 127.0.0.1 for the user to correct.
 */
export function defaultCompanionHost(pageHostname: string): string {
	if (typeof pageHostname !== 'string') return DEFAULT_COMPANION_HOST;
	const trimmed = pageHostname.trim();
	if (trimmed.length === 0) return DEFAULT_COMPANION_HOST;
	const lower = trimmed.toLowerCase();
	const unbracketed =
		lower.startsWith('[') && lower.endsWith(']') ? trimmed.slice(1, -1) : trimmed;
	const unbracketedLower = unbracketed.toLowerCase();
	if (
		unbracketedLower === 'localhost' ||
		unbracketedLower === '127.0.0.1' ||
		unbracketedLower === '::1'
	) {
		return DEFAULT_COMPANION_HOST;
	}
	if (isPrivateLanHost(unbracketed)) return unbracketed;
	return DEFAULT_COMPANION_HOST;
}

function validCompanionPort(port: string | number | null | undefined): string {
	if (port === undefined || port === null) return DEFAULT_COMPANION_PORT;
	const trimmed = String(port).trim();
	if (/^\d+$/.test(trimmed)) {
		const value = Number.parseInt(trimmed, 10);
		if (value >= 1 && value <= 65535) return String(value);
	}
	return DEFAULT_COMPANION_PORT;
}

export function buildCompanionBaseUrl(
	host?: string | null,
	port?: string | number | null,
): string {
	const normalized = host === undefined || host === null ? null : normalizeCompanionHost(host);
	const effectiveHost = normalized ?? DEFAULT_COMPANION_HOST;
	// An https origin already carries its own port (443 when omitted), so the
	// separate port field only applies to the legacy http address.
	if (effectiveHost.startsWith('https://')) return effectiveHost;
	return 'http://' + effectiveHost + ':' + validCompanionPort(port);
}

/**
 * Canonical HTTPS tunnel address for phone QR pairing, or null when the
 * input is not a usable tunnel address. An https origin is canonicalized
 * through buildCompanionBaseUrl (one trailing slash stripped, port kept);
 * a bare host with no scheme is treated as https://host (lowercased).
 * http origins, paths, spaces, and other garbage are rejected.
 */
export function normalizeTunnelAddress(input: string): string | null {
	if (typeof input !== 'string') return null;
	const trimmed = input.trim();
	if (trimmed.length === 0) return null;
	if (/^http:\/\//i.test(trimmed)) return null;
	const split = splitCompanionAddress(trimmed);
	if (split === null) return null;
	if (split.host.startsWith('https://')) return buildCompanionBaseUrl(split.host);
	// No scheme and split ok: a bare host pasted from a tunnel is https.
	return 'https://' + split.host.toLowerCase();
}

export function getCompanionHost(): string {
	if (typeof localStorage === 'undefined') return DEFAULT_COMPANION_HOST;
	const host = localStorage.getItem(COMPANION_HOST_KEY);
	if (host === null) return DEFAULT_COMPANION_HOST;
	return normalizeCompanionHost(host) ?? DEFAULT_COMPANION_HOST;
}

export function saveCompanionHost(host: string): void {
	if (typeof localStorage === 'undefined') return;
	const normalized = normalizeCompanionHost(host);
	if (normalized === null) localStorage.removeItem(COMPANION_HOST_KEY);
	else localStorage.setItem(COMPANION_HOST_KEY, normalized);
}

export function companionBaseUrl(): string {
	return buildCompanionBaseUrl(getCompanionHost(), getCompanionPort());
}

export function getCompanionBaseUrl(): string {
	return companionBaseUrl();
}

export type CompanionHealthResult =
	| { kind: 'ok'; ok: true; profiles: string[]; demoMain: boolean; lanAddresses: string[] }
	| { kind: 'origin-not-allowed'; ok: false; origin: string; configPath: string | null; message: string }
	| { kind: 'unreachable'; ok: false };

export async function companionHealthAt(
	baseUrl: string,
	timeoutMs?: number,
): Promise<CompanionHealthResult> {
	try {
		const response = await companionFetch(
			stripTrailingSlashes(baseUrl) + '/health',
			timeoutMs === undefined ? undefined : { signal: AbortSignal.timeout(timeoutMs) },
		);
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
		const data = (await response.json()) as { ok: boolean; profiles: string[]; demoMain?: unknown; lanAddresses?: unknown };
		const lanAddresses = Array.isArray(data.lanAddresses)
			? data.lanAddresses.filter((value): value is string => typeof value === 'string')
			: [];
		return { kind: 'ok', ok: true, profiles: data.profiles ?? [], demoMain: data.demoMain === true, lanAddresses };
	} catch {
		return { kind: 'unreachable', ok: false };
	}
}

/** Health check at the saved companion address. */
export async function companionHealth(): Promise<CompanionHealthResult> {
	return companionHealthAt(companionBaseUrl());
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
	timeoutMs: number = 8000,
): Promise<CompanionVerifyResult> {
	const base =
		port === undefined || port === null || String(port).trim().length === 0
			? companionBaseUrl()
			: buildCompanionBaseUrl(getCompanionHost(), port);
	return verifyCompanionTokenAt(base, token, timeoutMs);
}

async function verifyCompanionTokenAt(
	base: string,
	token: string | null,
	timeoutMs?: number,
): Promise<CompanionVerifyResult> {
	const value = typeof token === 'string' ? token.trim() : '';
	if (value.length === 0) return { kind: 'no-token', ok: false };
	try {
		const response = await companionFetch(base + '/pair-verify', {
			method: 'POST',
			headers: { 'x-stepwise-token': value },
			...(timeoutMs === undefined ? {} : { signal: AbortSignal.timeout(timeoutMs) }),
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

export type CompanionStatusKind =
	| 'unknown'
	| 'no-token'
	| 'unreachable'
	| 'origin-not-allowed'
	| 'outdated'
	| 'token-rejected'
	| 'ok';

export type CompanionHealthKind = CompanionHealthResult['kind'];
export type CompanionVerifyKind = CompanionVerifyResult['kind'];

/**
 * Pure mapping from the discriminated health/verify results to the single
 * status kind shown in the nav pill, dashboard, and lesson summaries.
 * Health failure takes precedence: a refused origin or an unreachable
 * companion is reported as-is and verify is not consulted (pass null).
 * Only when health is ok does the verify kind decide: ok stays ok,
 * unauthorized becomes token-rejected, and the rest map 1:1. A null verify
 * kind with ok health (verify never ran) maps to unknown.
 */
export function mapCompanionStatusKind(
	healthKind: CompanionHealthKind,
	verifyKind: CompanionVerifyKind | null = null,
	healthDemoMain?: boolean,
): CompanionStatusKind {
	if (healthKind === 'origin-not-allowed') return 'origin-not-allowed';
	if (healthKind === 'unreachable') return 'unreachable';
	if (healthKind === 'ok' && healthDemoMain === false) return 'outdated';
	switch (verifyKind) {
		case 'ok':
			return 'ok';
		case 'unauthorized':
			return 'token-rejected';
		case 'outdated':
			return 'outdated';
		case 'no-token':
			return 'no-token';
		case 'origin-not-allowed':
			return 'origin-not-allowed';
		case 'unreachable':
			return 'unreachable';
		default:
			return 'unknown';
	}
}

/** Short phrase for a status kind, at most four words (used after "Companion: "). */
export function companionStatusPhrase(kind: CompanionStatusKind): string {
	switch (kind) {
		case 'ok':
			return 'connected';
		case 'no-token':
			return 'no token saved';
		case 'unreachable':
			return 'not reachable';
		case 'origin-not-allowed':
			return 'origin blocked';
		case 'outdated':
			return 'update needed';
		case 'token-rejected':
			return 'token rejected';
		case 'unknown':
			return 'checking\u2026';
	}
}

/** Tailwind dot colour for a status kind: emerald when ok, neutral while unknown, amber otherwise. */
export function companionStatusDotClass(kind: CompanionStatusKind): string {
	if (kind === 'ok') return 'bg-emerald-500';
	if (kind === 'unknown') return 'bg-neutral-400';
	return 'bg-amber-500';
}

function stripTrailingSlashes(value: string): string {
	let url = value.trim();
	while (url.endsWith('/')) url = url.slice(0, -1);
	return url;
}

/**
 * Ordered companion base URLs to probe for one page. The saved address goes
 * first because it may be a tunnel or LAN address only that browser can
 * reach. Loopback follows, then localhost when it differs, and a private LAN
 * page hostname is added because a phone that opened the site at this PC's
 * LAN address reaches the companion there. A public page hostname is never a
 * candidate: the deployed site does not host the companion. Only the saved
 * address may be https; tunnels are remote choices, never automatic.
 */
export function companionProbeCandidates(savedBaseUrl: string, pageHostname: string): string[] {
	const candidates: string[] = [];
	const seen = new Set<string>();
	const add = (value: string | null | undefined) => {
		if (typeof value !== 'string') return;
		const url = stripTrailingSlashes(value);
		if (url.length === 0) return;
		const key = url.toLowerCase();
		if (seen.has(key)) return;
		seen.add(key);
		candidates.push(url);
	};
	add(savedBaseUrl);
	add('http://' + DEFAULT_COMPANION_HOST + ':' + DEFAULT_COMPANION_PORT);
	add('http://localhost:' + DEFAULT_COMPANION_PORT);
	const page = typeof pageHostname === 'string' ? pageHostname.trim().toLowerCase() : '';
	if (isPrivateLanHost(page)) add('http://' + page + ':' + DEFAULT_COMPANION_PORT);
	return candidates;
}

/** Result of probing every candidate for one page. */
export interface CompanionProbeResult {
	kind: CompanionStatusKind;
	/** The candidate this result is about, or the saved address when none answered. */
	url: string | null;
	/** Page origin the companion refused, for origin-not-allowed. */
	origin: string | null;
	/** The address saved in this browser, so a detail can name it. */
	savedUrl: string | null;
	/** True when /health answered but the token check did not complete. */
	answered?: boolean;
}

export interface CompanionProbeOptions {
	savedBaseUrl?: string;
	pageHostname?: string;
	pageOrigin?: string;
	token?: string | null;
	timeoutMs?: number;
}

/**
 * Probe the candidate addresses in order with a short timeout per candidate.
 * The first reachable companion wins. An origin refusal stops the probe
 * because the companion is running and only its config refuses this page.
 * A rejected or missing token also stops, since another address would hit
 * the same token. Only an unreachable candidate falls through to the next.
 */
export async function probeCompanionStatus(
	options: CompanionProbeOptions = {},
): Promise<CompanionProbeResult> {
	const saved =
		options.savedBaseUrl !== undefined
			? stripTrailingSlashes(options.savedBaseUrl)
			: stripTrailingSlashes(companionBaseUrl());
	const pageHostname =
		options.pageHostname !== undefined
			? options.pageHostname
			: typeof window !== 'undefined'
				? window.location.hostname
				: '';
	const pageOrigin =
		options.pageOrigin !== undefined
			? options.pageOrigin
			: typeof window !== 'undefined'
				? window.location.origin
				: '';
	const token = options.token !== undefined ? options.token : getCompanionToken();
	const timeoutMs = options.timeoutMs ?? 4000;
	const candidates = companionProbeCandidates(saved, pageHostname);
	const savedUrl = saved.length > 0 ? saved : (candidates[0] ?? null);
	for (const url of candidates) {
		const candidateTimeoutMs = url.startsWith('https://') ? Math.max(timeoutMs, 8000) : timeoutMs;
		const health = await companionHealthAt(url, candidateTimeoutMs);
		if (health.kind === 'unreachable') continue;
		if (health.kind === 'origin-not-allowed') {
			return {
				kind: 'origin-not-allowed',
				url,
				origin: health.origin || pageOrigin || null,
				savedUrl,
			};
		}
		let verifyKind: CompanionVerifyKind | null = null;
		let origin: string | null = null;
		if (health.demoMain) {
			const verify = await verifyCompanionTokenAt(url, token, candidateTimeoutMs);
			verifyKind = verify.kind;
			if (verify.kind === 'origin-not-allowed') origin = verify.origin || pageOrigin || null;
		}
		if (verifyKind === 'origin-not-allowed') {
			return { kind: 'origin-not-allowed', url, origin, savedUrl, answered: true };
		}
		return {
			kind: mapCompanionStatusKind(health.kind, verifyKind, health.demoMain),
			url,
			origin: null,
			savedUrl,
			answered: true,
		};
	}
	return { kind: 'unreachable', url: savedUrl, origin: null, savedUrl };
}

export interface CompanionStatusDetailInput {
	kind: CompanionStatusKind;
	url?: string | null;
	origin?: string | null;
	savedUrl?: string | null;
	/** True when /health answered but the token check did not complete. */
	answered?: boolean;
}

/**
 * One plain sentence explaining a companion status: where it answered, where
 * it did not, or which origin its config refused. No dash punctuation.
 */
export function companionStatusDetail(status: CompanionStatusDetailInput): string {
	const url = status.url ?? null;
	const saved = status.savedUrl ?? null;
	const fallbackNote =
		url !== null && saved !== null && url !== saved
			? ' Your saved address ' + saved + ' did not answer.'
			: '';
	switch (status.kind) {
		case 'ok':
			return (url ? 'Connected at ' + url + '.' : 'Connected.') + fallbackNote;
		case 'no-token':
			return (
				(url
					? 'Companion answered at ' + url + ', but no token is saved. Pair it to run code.'
					: 'No token saved. Pair the companion to run code.') + fallbackNote
			);
		case 'unreachable':
			if (status.answered && url) {
				return (
					'The companion answered at ' +
					url +
					', but the token check failed there. Check the token and try again.'
				);
			}
			return 'Not reachable at ' + (url ?? saved ?? 'the companion address') + '. Is it running?';
		case 'origin-not-allowed': {
			const at = url ?? 'the companion';
			return (
				(status.origin
					? 'Origin ' + status.origin + ' is not allowed at ' + at + '.'
					: 'Origin is not allowed at ' + at + '.') +
				' Pair from this site to save this origin automatically, or add it to allowedOrigins and restart.' +
				fallbackNote
			);
		}
		case 'outdated':
			return (
				(url ? 'Companion at ' + url + ' is an older build.' : 'Companion is an older build.') +
				' Reinstall it with the setup command.' +
				fallbackNote
			);
		case 'token-rejected':
			return (
				(url ? 'Token rejected at ' + url + '.' : 'Token rejected.') +
				' Paste the token from the companion terminal again.' +
				fallbackNote
			);
		case 'unknown':
			return 'Checking the companion.';
	}
}

/**
 * Whether a check made against the saved address may replace the shared
 * status. An ok result always wins. A failure is written only when the
 * current status is not ok, or is about the same address: a probe-resolved
 * working fallback must not be clobbered by a saved-only failure.
 */
export function shouldWriteCompanionStatus(
	current: { kind: CompanionStatusKind; url?: string | null },
	next: { kind: CompanionStatusKind; url?: string | null },
): boolean {
	if (next.kind === 'ok') return true;
	if (current.kind !== 'ok') return true;
	const currentUrl =
		typeof current.url === 'string' ? stripTrailingSlashes(current.url).toLowerCase() : '';
	const nextUrl = typeof next.url === 'string' ? stripTrailingSlashes(next.url).toLowerCase() : '';
	return currentUrl.length > 0 && currentUrl === nextUrl;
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
	demoMain?: string;
}

/**
 * Positive-only demoMain capability cache, keyed by companion base URL.
 * A companion that lacks demoMain support (pre-dates it) is never cached,
 * so an upgraded companion is picked up on the next probe/reload.
 */
let companionDemoMainCapableBaseUrl: string | null = null;

/** Clear the positive-only demoMain capability cache (used by tests). */
export function resetCompanionDemoMainCapabilityCache(): void {
	companionDemoMainCapableBaseUrl = null;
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
	const demoMain = extras?.demoMain;
	if (typeof demoMain === 'string' && demoMain.trim().length > 0) {
		const baseUrl = companionBaseUrl();
		if (companionDemoMainCapableBaseUrl !== baseUrl) {
			const health = await companionHealth();
			if (health.kind !== 'ok' || !health.demoMain) return null;
			companionDemoMainCapableBaseUrl = baseUrl;
		}
	}
	try {
		const response = await companionFetch(companionBaseUrl() + '/run', {
			// Must exceed the longest legitimate server-side wait: test profiles cap
			// at 300s and the run-slot queue wait caps at 60s, so 660s covers a queued
			// 300s run (300s + 60s) with generous margin instead of aborting it mid-flight.
			signal: AbortSignal.timeout(660_000),
			method: 'POST',
			headers: { 'content-type': 'application/json', 'x-stepwise-token': token },
			body: JSON.stringify({
				profile,
				code,
				...(testFiles ? { testFiles } : {}),
				...(extras?.files ? { files: extras.files } : {}),
				...(extras?.argv ? { argv: extras.argv } : {}),
				...(extras?.stdin !== undefined ? { stdin: extras.stdin } : {}),
				...(extras?.demoMain !== undefined ? { demoMain: extras.demoMain } : {}),
			}),
		});
		if (!response.ok) return null;
		return (await response.json()) as RunResult;
	} catch {
		return null;
	}
}

export interface SnippetRunInput {
	profile: ProfileName;
	code: string;
	argv?: string[];
	stdin?: string;
	demoMain?: string;
	/**
	 * Component-bound app-server submit: sets the remote form fields, ticks,
	 * submits, and returns the remote result. A throw from submit is mapped
	 * to a skipped result; an undefined return means no result came back.
	 */
	submitToServer: () => Promise<RunResult | undefined>;
}

export interface SnippetRunOutcome {
	result: RunResult;
	via: string;
}

/**
 * Run one self-contained snippet: companion first (when a token is saved),
 * app-server remote fallback second. Entry filenames per language
 * (main.rs/main.go/main.dart/main.py) are applied server/companion-side
 * by profile, so callers pass only code plus profile.
 */
export async function runSnippet(input: SnippetRunInput): Promise<SnippetRunOutcome> {
	const companionRun = await tryCompanionRun(
		input.profile,
		input.code,
		undefined,
		input.argv !== undefined || input.stdin !== undefined || input.demoMain !== undefined
			? { argv: input.argv, stdin: input.stdin, demoMain: input.demoMain }
			: undefined,
	);
	// Backstop: a companion that claims demoMain support but still runs the
	// learner lib code as the entrypoint reports a missing-main error. Treat
	// that as no companion result so the app-server fallback below runs it.
	let companion = companionRun;
	if (
		companionRun &&
		companionRun.kind === 'ran' &&
		typeof input.demoMain === 'string' &&
		input.demoMain.trim().length > 0 &&
		((input.profile === 'rust-run' && /main`? function not found|E0601/.test(companionRun.stderr)) ||
			(input.profile === 'go-run' &&
				/function main is undeclared in the main package|undefined: main\b/.test(companionRun.stderr)))
	) {
		companion = null;
	}
	if (companion) return { result: companion, via: 'Ran via companion' };
	let remoteResult: RunResult | undefined;
	try {
		remoteResult = await input.submitToServer();
	} catch (err) {
		return {
			result: { kind: 'skipped', reason: 'Runner error: ' + (err instanceof Error ? err.message : String(err)) },
			via: 'Runner unavailable',
		};
	}
	if (remoteResult) return { result: remoteResult, via: 'Ran via app server' };
	return {
		result: {
			kind: 'skipped',
			reason:
				'No runner answered. Pair the companion so code runs on your machine, or continue without running.',
		},
		via: 'Runner unavailable',
	};
}

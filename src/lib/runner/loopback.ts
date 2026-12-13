import { getRequestEvent } from '$app/server';
import { error } from '@sveltejs/kit';

// Loopback guard for the app-server runner: it executes learner code with
// local toolchains, so it must only be reachable from this machine. Bind
// requirement: run the dev server bound to loopback (for example
// vite dev --host 127.0.0.1) so a forged Host header from another machine
// cannot reach the handler at all; this hostname check is the second layer
// for requests that arrive with a non-loopback Host (proxies, tunnels).
// Kept OUT of runner.remote.ts: every export of a .remote.ts module must be
// a remote function, and Kit rejects plain helper exports at runtime.

export function isLoopbackHostname(hostname: string): boolean {
	const host = hostname.trim().toLowerCase();
	return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

export function isLoopbackRequestUrl(url: string): boolean {
	try {
		return isLoopbackHostname(new URL(url).hostname);
	} catch {
		return false;
	}
}

/** True when an adapter-supplied client address is loopback (v4 127.0.0.0/8, ::1, or localhost). */
export function isLoopbackClientAddress(address: string): boolean {
	if (typeof address !== 'string') return false;
	let host = address.trim().toLowerCase();
	if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
	if (host.startsWith('::ffff:')) host = host.slice('::ffff:'.length);
	if (host === 'localhost' || host === '::1' || host === '0:0:0:0:0:0:0:1') return true;
	const parts = host.split('.');
	if (parts.length !== 4 || !parts.every((p) => /^\d+$/.test(p))) return false;
	const octets = parts.map((p) => Number.parseInt(p, 10));
	return octets.every((o) => o >= 0 && o <= 255) && octets[0] === 127;
}

/**
 * Pure loopback decision: the request URL host must be loopback, and when
 * the adapter supplies a client address it must be loopback too (so a forged
 * localhost Host from another machine still fails). A missing or empty client
 * address (adapter unavailable, or getClientAddress threw in the caller and
 * fell back to undefined) keeps the existing URL-host check alone.
 */
export function isLoopbackRequestAllowed(clientAddress: string | null | undefined, requestUrl: string): boolean {
	if (!isLoopbackRequestUrl(requestUrl)) return false;
	if (clientAddress === null || clientAddress === undefined || clientAddress.trim() === '') return true;
	return isLoopbackClientAddress(clientAddress);
}

export function assertLoopbackRequest(clientAddress?: string | null): void {
	const { request } = getRequestEvent();
	if (!isLoopbackRequestAllowed(clientAddress, request.url)) {
		throw error(403, 'Runner is only available from a loopback address. Bind the server to 127.0.0.1 and open it locally.');
	}
}

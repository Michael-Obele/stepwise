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

export function assertLoopbackRequest(): void {
	const { request } = getRequestEvent();
	if (!isLoopbackRequestUrl(request.url)) {
		throw error(403, 'Runner is only available from a loopback address. Bind the server to 127.0.0.1 and open it locally.');
	}
}

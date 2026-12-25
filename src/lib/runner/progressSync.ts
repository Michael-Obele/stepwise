import { companionBaseUrl, companionFetch, getCompanionToken } from './clientRun';
import { companionStatus } from './companionStatus.svelte';
import { parseProgress, progressCounts, serializeProgress } from '#lib/progress/exportImport';
import type { ProgressCounts, ProgressExport } from '#lib/progress/exportImport';
import { loadProgress, mergeProgressIntoDb } from '#lib/progress/store';

// How long one sync may take before it is treated as unreachable. Generous
// enough for a slow tailnet hop, short enough that the dashboard is not stuck.
const SYNC_TIMEOUT_MS = 20_000;

export type ProgressSyncResult =
	| { kind: 'ok'; ok: true; counts: ProgressCounts; serverCounts: ProgressCounts }
	| { kind: 'no-token'; ok: false; message: string }
	| { kind: 'unauthorized'; ok: false; message: string }
	| { kind: 'origin-not-allowed'; ok: false; message: string }
	| { kind: 'invalid'; ok: false; message: string }
	| { kind: 'timeout'; ok: false; message: string }
	| { kind: 'unreachable'; ok: false; message: string }
	| { kind: 'server-error'; ok: false; message: string }
	| { kind: 'local-error'; ok: false; message: string };

async function responseMessage(response: Response, fallback: string): Promise<string> {
	try {
		const body = (await response.json()) as { message?: unknown };
		if (typeof body.message === 'string' && body.message.length > 0) return body.message;
	} catch {
		// Keep the fallback when the body is not JSON.
	}
	return fallback;
}

/**
 * Base URL for one sync. An explicit address wins (tests and advanced
 * callers), then the address the status probe resolved, then the saved
 * address. The saved address is never rewritten.
 */
export function resolveCompanionSyncBaseUrl(
	explicitBaseUrl?: string | null,
	resolvedUrl?: string | null,
	savedBaseUrl: string = companionBaseUrl(),
): string {
	const explicit = typeof explicitBaseUrl === 'string' ? explicitBaseUrl.trim() : '';
	if (explicit.length > 0) return explicit;
	const resolved = typeof resolvedUrl === 'string' ? resolvedUrl.trim() : '';
	if (resolved.length > 0) return resolved;
	return savedBaseUrl;
}

/**
 * Push this browser's progress to the companion's shared store, then merge
 * the merged copy it returns back into this browser. Both devices that point
 * at the same companion end up with the same union. Returns plain error kinds
 * for the dashboard rather than throwing.
 */
export async function syncProgressWithCompanion(
	baseUrl?: string,
	token: string | null = getCompanionToken(),
): Promise<ProgressSyncResult> {
	const value = typeof token === 'string' ? token.trim() : '';
	if (value.length === 0) {
		return { kind: 'no-token', ok: false, message: 'No companion token saved yet. Pair the companion first.' };
	}
	let local: ProgressExport;
	try {
		local = parseProgress(serializeProgress(await loadProgress()));
	} catch (err) {
		return {
			kind: 'local-error',
			ok: false,
			message: 'Could not read progress in this browser: ' + (err instanceof Error ? err.message : String(err)),
		};
	}
	const savedBaseUrl = companionBaseUrl().replace(/\/+$/, '');
	const base = resolveCompanionSyncBaseUrl(baseUrl, companionStatus.url, savedBaseUrl).replace(
		/\/+$/,
		'',
	);
	let response: Response;
	try {
		response = await companionFetch(base + '/sync', {
			method: 'POST',
			headers: { 'content-type': 'application/json', 'x-stepwise-token': value },
			body: JSON.stringify({ progress: local }),
			signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
		});
	} catch (err) {
		// AbortSignal.timeout rejects with a TimeoutError DOMException in most
		// engines and an AbortError in some older ones; both mean "too slow".
		const name = err instanceof Error ? err.name : '';
		if (name === 'TimeoutError' || name === 'AbortError') {
			return { kind: 'timeout', ok: false, message: 'The companion took too long to answer. It may be busy.' };
		}
		return {
			kind: 'unreachable',
			ok: false,
			message:
				'The companion did not answer at ' +
				base +
				'.' +
				(base !== savedBaseUrl ? ' The saved address is ' + savedBaseUrl + '.' : '') +
				' Is it running?',
		};
	}
	if (response.status === 401) {
		return {
			kind: 'unauthorized',
			ok: false,
			message: 'Companion rejected the saved token. Paste the token from its terminal again.',
		};
	}
	if (response.status === 403) {
		return {
			kind: 'origin-not-allowed',
			ok: false,
			message: 'Companion refused this page origin. Add it in companion.json and restart.',
		};
	}
	if (response.status === 400) {
		return {
			kind: 'invalid',
			ok: false,
			message: await responseMessage(response, 'Companion rejected the progress body.'),
		};
	}
	if (!response.ok) {
		return {
			kind: 'server-error',
			ok: false,
			message: await responseMessage(response, 'Companion answered status ' + response.status + '.'),
		};
	}
	let merged: ProgressExport;
	try {
		const body = (await response.json()) as { merged?: unknown };
		merged = parseProgress(JSON.stringify(body.merged));
	} catch {
		return { kind: 'invalid', ok: false, message: 'Companion sent back an unreadable progress response.' };
	}
	try {
		const { counts } = await mergeProgressIntoDb(merged);
		return { kind: 'ok', ok: true, counts, serverCounts: progressCounts(merged) };
	} catch (err) {
		return {
			kind: 'local-error',
			ok: false,
			message: 'Could not save synced progress in this browser: ' + (err instanceof Error ? err.message : String(err)),
		};
	}
}

import { companionBaseUrl, getCompanionToken } from './clientRun';
import { parseProgress, progressCounts, serializeProgress } from '../progress/exportImport';
import type { ProgressCounts, ProgressExport } from '../progress/exportImport';
import { loadProgress, mergeProgressIntoDb } from '../progress/store';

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
 * Push this browser's progress to the companion's shared store, then merge
 * the merged copy it returns back into this browser. Both devices that point
 * at the same companion end up with the same union. Returns plain error kinds
 * for the dashboard rather than throwing.
 */
export async function syncProgressWithCompanion(
	baseUrl: string = companionBaseUrl(),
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
	const base = baseUrl.replace(/\/+$/, '');
	let response: Response;
	try {
		response = await fetch(base + '/sync', {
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
			message: 'The companion did not answer at ' + base + '. Is it running?',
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

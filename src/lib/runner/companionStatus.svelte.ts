import {
	companionBaseUrl,
	mapCompanionStatusKind,
	probeCompanionStatus,
	type CompanionHealthKind,
	type CompanionStatusKind,
	type CompanionVerifyKind,
} from './clientRun';

export {
	companionStatusDetail,
	companionStatusDotClass,
	companionStatusPhrase,
	mapCompanionStatusKind,
	type CompanionHealthKind,
	type CompanionStatusKind,
	type CompanionVerifyKind,
} from './clientRun';

export interface CompanionStatus {
	kind: CompanionStatusKind;
	checkedAt: number | null;
	/** The companion address this status is about, when a check has run. */
	url: string | null;
	/** Page origin the companion refused, for origin-not-allowed. */
	origin?: string | null;
	/** The address saved in this browser, so a detail can name it. */
	savedUrl?: string | null;
	/** True when /health answered but the token check did not complete. */
	answered?: boolean;
}

/** Single module-level status shared by the nav pill, dashboard, and lesson summaries. */
export const companionStatus: CompanionStatus = $state({
	kind: 'unknown',
	checkedAt: null,
	url: null,
	origin: null,
	savedUrl: null,
	answered: false,
});

let pollingStarted = false;
let inFlight: Promise<CompanionStatus> | null = null;

/**
 * Set the store kind, address and origin (and stamp checkedAt). savedUrl
 * defaults to url, but a caller reporting a fallback address must pass the
 * address actually saved in this browser so the detail can name it.
 */
export function setCompanionStatusKind(
	kind: CompanionStatusKind,
	url: string | null = null,
	origin: string | null = null,
	savedUrl: string | null = url,
): void {
	companionStatus.kind = kind;
	companionStatus.url = url;
	companionStatus.origin = origin;
	companionStatus.savedUrl = savedUrl;
	companionStatus.answered = false;
	companionStatus.checkedAt = Date.now();
}

/**
 * Set the store from a health/verify pair already fetched by the caller
 * (for example the pairing box), so no second fetch is needed.
 */
export function setCompanionStatusFromChecks(
	healthKind: CompanionHealthKind,
	verifyKind: CompanionVerifyKind | null = null,
	healthDemoMain?: boolean,
): void {
	setCompanionStatusKind(
		mapCompanionStatusKind(healthKind, verifyKind, healthDemoMain),
		companionBaseUrl(),
	);
}

/**
 * Base URL for companion requests: the resolved reachable companion address
 * when known, otherwise probe and use the first answering candidate, else
 * fall back to the saved address.
 */
export async function resolveCompanionRequestBaseUrl(): Promise<string> {
	if (companionStatus.kind === 'ok' && companionStatus.url) return companionStatus.url;
	try {
		const status = await refreshCompanionStatus();
		if (status.url) return status.url;
	} catch {
		// Fall through to the saved address and its error text.
	}
	return companionBaseUrl();
}

/**
 * Probe the saved address, then loopback and a private LAN fallback, and
 * store the mapped status with the address that answered. The saved address
 * is never rewritten. Concurrent calls share the in-flight check. No-op on
 * the server.
 */
export function refreshCompanionStatus(): Promise<CompanionStatus> {
	if (typeof window === 'undefined') return Promise.resolve(companionStatus);
	if (inFlight) return inFlight;
	inFlight = (async () => {
		try {
			const result = await probeCompanionStatus({
				savedBaseUrl: companionBaseUrl(),
				pageHostname: window.location.hostname,
				pageOrigin: window.location.origin,
			});
			companionStatus.kind = result.kind;
			companionStatus.url = result.url;
			companionStatus.origin = result.origin;
			companionStatus.savedUrl = result.savedUrl;
			companionStatus.answered = result.answered === true;
			companionStatus.checkedAt = Date.now();
		} finally {
			inFlight = null;
		}
		return companionStatus;
	})();
	return inFlight;
}

/**
 * Start the 30s poll plus a window-focus refresh, once. Refreshes at once
 * only when no check has completed yet.
 */
export function ensureCompanionStatusPolling(): void {
	if (pollingStarted) return;
	if (typeof window === 'undefined') return;
	pollingStarted = true;
	window.addEventListener('focus', () => {
		void refreshCompanionStatus();
	});
	setInterval(() => {
		void refreshCompanionStatus();
	}, 30_000);
	if (companionStatus.checkedAt === null) {
		void refreshCompanionStatus();
	}
}

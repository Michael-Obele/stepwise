import {
	companionHealth,
	mapCompanionStatusKind,
	verifyCompanionToken,
	type CompanionHealthKind,
	type CompanionStatusKind,
	type CompanionVerifyKind,
} from './clientRun';

export {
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
}

/** Single module-level status shared by the nav pill, dashboard, and lesson summaries. */
export const companionStatus: CompanionStatus = $state({ kind: 'unknown', checkedAt: null });

let pollingStarted = false;
let inFlight: Promise<CompanionStatus> | null = null;

/** Set the store kind (and stamp checkedAt) from an already-known kind. */
export function setCompanionStatusKind(kind: CompanionStatusKind): void {
	companionStatus.kind = kind;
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
	setCompanionStatusKind(mapCompanionStatusKind(healthKind, verifyKind, healthDemoMain));
}

/**
 * Run one health check (and a token verify when health is ok) and store the
 * mapped kind. Concurrent calls share the in-flight check. No-op on the server.
 */
export function refreshCompanionStatus(): Promise<CompanionStatus> {
	if (typeof window === 'undefined') return Promise.resolve(companionStatus);
	if (inFlight) return inFlight;
	inFlight = (async () => {
		try {
			const health = await companionHealth();
			let verifyKind: CompanionVerifyKind | null = null;
			if (health.kind === 'ok' && health.demoMain) {
				const verify = await verifyCompanionToken();
				verifyKind = verify.kind;
			}
			setCompanionStatusFromChecks(
				health.kind,
				verifyKind,
				health.kind === 'ok' ? health.demoMain : undefined,
			);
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

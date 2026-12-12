// Shared reactive reduced-motion preference for landing wrappers.
// Effective reduced = data-motion==='reduce' OR (data-motion!=='full' AND the
// prefers-reduced-motion media query matches). Before the first client check
// the value is null (undecided) so callers can render plain, motionless
// content instead of mounting an animation that may flash.
let mediaReduced = $state(false);
let dataMotion = $state<string | undefined>(undefined);
let decided = $state(false);
let started = false;
let mediaQuery: MediaQueryList | null = null;

function sync(): void {
	if (typeof window === 'undefined') return;
	dataMotion = document.documentElement.dataset.motion;
	mediaReduced = mediaQuery?.matches ?? false;
	decided = true;
}

/** Start listening once (media change + data-motion attribute). Idempotent. */
export function ensureReducedMotion(): void {
	if (started || typeof window === 'undefined') return;
	started = true;
	mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
	mediaQuery.addEventListener?.('change', (event) => {
		mediaReduced = event.matches;
	});
	if (typeof MutationObserver !== 'undefined') {
		new MutationObserver(() => {
			dataMotion = document.documentElement.dataset.motion;
		}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
	}
	sync();
}

/** Reactive effective reduced-motion value: true, false, or null when undecided. */
export function reducedMotion(): boolean | null {
	const isDecided = decided;
	const attr = dataMotion;
	const media = mediaReduced;
	if (!isDecided) return null;
	return attr === 'reduce' || (attr !== 'full' && media);
}

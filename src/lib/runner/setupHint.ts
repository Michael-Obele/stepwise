/**
 * Pure decision logic for the contextual code-setup hint in the lesson
 * player. Kept free of Svelte and storage so the show/hide rules can be
 * unit tested without a browser.
 */

/** IDB settings key recording that the learner dismissed the setup hint. */
export const CODE_SETUP_HINT_DISMISSED_KEY = 'codeSetupHintDismissed';

export interface SetupHintInputs {
	stepType: string | null | undefined;
	examMode: boolean;
	probe: boolean;
	/** Saved companion token, or null/empty when none is saved. */
	companionToken: string | null | undefined;
	/**
	 * Whether a runner can run this lesson's language right now.
	 * true: a runner is available. false: no runner is available.
	 * null/undefined: not known yet (still checking); callers must not
	 * show the hint in that state, so it never flashes in and out.
	 */
	runnerReady: boolean | null | undefined;
	dismissed: boolean;
}

/**
 * Show the hint only at the moment it is useful: on a code-running step
 * ('run' or 'edit') in a normal lesson, with no saved companion token,
 * no ready runner for the language, and no earlier dismissal.
 * Exam and probe (test-out) lessons never show it.
 */
export function shouldShowSetupHint(input: SetupHintInputs): boolean {
	if (input.dismissed) return false;
	if (input.examMode) return false;
	if (input.probe) return false;
	if (input.stepType !== 'run' && input.stepType !== 'edit') return false;
	if (typeof input.companionToken === 'string' && input.companionToken.trim().length > 0) return false;
	if (input.runnerReady !== false) return false;
	return true;
}

/** App-server runner status entry, as returned by statusProfiles(). */
export interface RunnerStatusEntryLike {
	language: string;
	present: boolean;
}

/**
 * Display name used in app-server runner status for a lesson step
 * language ('go' -> 'Go', 'rust' -> 'Rust', 'dart' -> 'Dart',
 * 'python' -> 'Python'), or null for a language with no runner profile.
 * Matching mirrors runProfileForLang: case-insensitive prefix.
 */
export function runnerStatusLanguageForLang(lang: string | null | undefined): string | null {
	if (typeof lang !== 'string') return null;
	const lower = lang.toLowerCase();
	if (lower.startsWith('go')) return 'Go';
	if (lower.startsWith('rust')) return 'Rust';
	if (lower.startsWith('dart')) return 'Dart';
	if (lower.startsWith('python')) return 'Python';
	return null;
}

/**
 * Whether the app-server runner status says this language is present.
 * Returns null while the status is unknown (no entries yet, or a language
 * with no runner profile), true/false once an entry for the language
 * is known. Callers pass null through to shouldShowSetupHint, which
 * hides the hint while the check is still running.
 */
export function runnerReadyForLanguage(
	entries: readonly RunnerStatusEntryLike[] | null | undefined,
	lang: string | null | undefined,
): boolean | null {
	if (!entries) return null;
	const language = runnerStatusLanguageForLang(lang);
	if (language === null) return null;
	const entry = entries.find((e) => e.language.toLowerCase() === language.toLowerCase());
	if (!entry) return false;
	return entry.present;
}

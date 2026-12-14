import { describe, expect, test } from 'bun:test';
import {
	CODE_SETUP_HINT_DISMISSED_KEY,
	runnerReadyForLanguage,
	runnerStatusLanguageForLang,
	shouldShowSetupHint,
	type SetupHintInputs,
} from '../src/lib/runner/setupHint';

const base: SetupHintInputs = {
	stepType: 'run',
	examMode: false,
	probe: false,
	companionToken: null,
	runnerReady: false,
	dismissed: false,
};

describe('shouldShowSetupHint', () => {
	test('shows on a run step with no token, no ready runner, not dismissed', () => {
		expect(shouldShowSetupHint(base)).toBe(true);
	});

	test('shows on an edit step under the same conditions', () => {
		expect(shouldShowSetupHint({ ...base, stepType: 'edit' })).toBe(true);
	});

	test('hidden on non-code steps', () => {
		for (const stepType of ['say', 'showCode', 'predict', 'quiz', 'fill', 'recap', null, undefined]) {
			expect(shouldShowSetupHint({ ...base, stepType })).toBe(false);
		}
	});

	test('hidden in exam mode and in probe lessons', () => {
		expect(shouldShowSetupHint({ ...base, examMode: true })).toBe(false);
		expect(shouldShowSetupHint({ ...base, probe: true })).toBe(false);
		expect(shouldShowSetupHint({ ...base, stepType: 'edit', examMode: true, probe: true })).toBe(false);
	});

	test('hidden when a companion token is saved', () => {
		expect(shouldShowSetupHint({ ...base, companionToken: 'saved-token' })).toBe(false);
		expect(shouldShowSetupHint({ ...base, stepType: 'edit', companionToken: 'saved-token' })).toBe(false);
	});

	test('empty or whitespace token counts as no token', () => {
		expect(shouldShowSetupHint({ ...base, companionToken: '' })).toBe(true);
		expect(shouldShowSetupHint({ ...base, companionToken: '   ' })).toBe(true);
		expect(shouldShowSetupHint({ ...base, companionToken: undefined })).toBe(true);
	});

	test('hidden when a runner is ready, and while readiness is still unknown', () => {
		expect(shouldShowSetupHint({ ...base, runnerReady: true })).toBe(false);
		expect(shouldShowSetupHint({ ...base, runnerReady: null })).toBe(false);
		expect(shouldShowSetupHint({ ...base, runnerReady: undefined })).toBe(false);
	});

	test('hidden once dismissed', () => {
		expect(shouldShowSetupHint({ ...base, dismissed: true })).toBe(false);
	});

	test('dismissal key is the persisted settings key', () => {
		expect(CODE_SETUP_HINT_DISMISSED_KEY).toBe('codeSetupHintDismissed');
	});
});

describe('runnerStatusLanguageForLang', () => {
	test('maps supported languages, case-insensitively', () => {
		expect(runnerStatusLanguageForLang('go')).toBe('Go');
		expect(runnerStatusLanguageForLang('Go')).toBe('Go');
		expect(runnerStatusLanguageForLang('rust')).toBe('Rust');
		expect(runnerStatusLanguageForLang('dart')).toBe('Dart');
		expect(runnerStatusLanguageForLang('python')).toBe('Python');
		expect(runnerStatusLanguageForLang('python3')).toBe('Python');
	});

	test('returns null for unsupported or missing languages', () => {
		expect(runnerStatusLanguageForLang('java')).toBeNull();
		expect(runnerStatusLanguageForLang('')).toBeNull();
		expect(runnerStatusLanguageForLang(null)).toBeNull();
		expect(runnerStatusLanguageForLang(undefined)).toBeNull();
	});
});

describe('runnerReadyForLanguage', () => {
	const entries = [
		{ language: 'Go', present: true },
		{ language: 'Rust', present: false },
		{ language: 'Dart', present: false },
		{ language: 'Python', present: true },
	];

	test('true only when the entry for the language is present', () => {
		expect(runnerReadyForLanguage(entries, 'go')).toBe(true);
		expect(runnerReadyForLanguage(entries, 'rust')).toBe(false);
		expect(runnerReadyForLanguage(entries, 'dart')).toBe(false);
		expect(runnerReadyForLanguage(entries, 'python')).toBe(true);
	});

	test('false when the loaded status has no entry for the language', () => {
		expect(runnerReadyForLanguage([{ language: 'Go', present: true }], 'rust')).toBe(false);
		expect(runnerReadyForLanguage([], 'go')).toBe(false);
	});

	test('null while status is unknown or the language has no profile', () => {
		expect(runnerReadyForLanguage(undefined, 'go')).toBeNull();
		expect(runnerReadyForLanguage(null, 'go')).toBeNull();
		expect(runnerReadyForLanguage(entries, 'java')).toBeNull();
		expect(runnerReadyForLanguage(entries, null)).toBeNull();
	});
});

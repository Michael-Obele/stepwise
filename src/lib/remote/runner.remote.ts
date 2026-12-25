import { form, getRequestEvent, query } from '$app/server';
import * as v from 'valibot';
import { assertLoopbackRequest } from '#lib/runner/loopback';
import { isSafeProjectFilePath, runProfile, statusProfiles, validateProjectFiles } from '#lib/runner/profiles';
import type { ProfileName } from '#lib/runner/profiles';

const MAX_FILE = 1024 * 1024;
const MAX_FILES = 50;
const MAX_TOTAL = 2 * 1024 * 1024;
const MAX_CODE_BASE64 = 1_400_000;

/**
 * Remote form/query handlers take no event argument in this Kit version, so
 * read the event here: event.getClientAddress() plus the loopback guard.
 * If the address is unavailable or throws, return undefined and
 * assertLoopbackRequest falls back to its existing URL-host check alone.
 */
function requestClientAddress(): string | undefined {
	try {
		const event = getRequestEvent();
		const address = event.getClientAddress();
		return address && address.trim() !== '' ? address : undefined;
	} catch {
		return undefined;
	}
}

function parseArgv(text: string): string[] | null {
	if (text.trim() === '') return [];
	try {
		const value: unknown = JSON.parse(text);
		if (!Array.isArray(value) || value.length > 8) return null;
		if (!value.every((a) => typeof a === 'string' && a.length <= 4096)) return null;
		return value as string[];
	} catch {
		return null;
	}
}

function parseStdin(text: string): string | null {
	if (text.trim() === '') return '';
	try {
		const value: unknown = JSON.parse(text);
		if (typeof value !== 'string' || value.length > 10 * 1024) return null;
		return value;
	} catch {
		return null;
	}
}

function parseDemoMain(text: string): string | null {
	if (text.trim() === '') return '';
	try {
		const value: unknown = JSON.parse(text);
		if (typeof value !== 'string' || value.length > 16000) return null;
		return value;
	} catch {
		return null;
	}
}

function parseProjectFiles(text: string): Record<string, string> | null {
	if (text.trim() === '') return {};
	try {
		const value: unknown = JSON.parse(text);
		if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
		if (!validateProjectFiles(value as Record<string, string>)) return null;
		return value as Record<string, string>;
	} catch {
		return null;
	}
}

function parseTestFiles(text: string): Record<string, string> | null {
	try {
		const value: unknown = JSON.parse(text);
		if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
		const entries = Object.entries(value as Record<string, unknown>);
		if (entries.length > MAX_FILES) return null;
		let total = 0;
		for (const [key, val] of entries) {
			if (typeof val !== 'string' || val.length > MAX_FILE) return null;
			total += val.length;
			if (total > MAX_TOTAL) return null;
			if (!isSafeProjectFilePath(key)) return null;
		}
		return value as Record<string, string>;
	} catch {
		return null;
	}
}

const runInputSchema = v.object({
	profile: v.picklist(['dart-run', 'dart-test', 'go-run', 'go-test', 'rust-run', 'rust-test', 'python-run', 'python-test']),
	code: v.pipe(
		v.string(),
		v.maxLength(MAX_CODE_BASE64),
		v.check((text) => /^[A-Za-z0-9+/]*={0,2}$/.test(text)),
		v.transform((text) => Buffer.from(text, 'base64').toString('utf8')),
	),
	testFiles: v.optional(
		v.pipe(
			v.string(),
			v.maxLength(MAX_TOTAL),
			v.check((text) => parseTestFiles(text) !== null),
			v.transform((text) => parseTestFiles(text) as Record<string, string>),
		),
	),
	// Project-scale additions, same JSON-string encoding as testFiles: files is a
	// JSON object of learner project files, argv a JSON array of strings (<=8),
	// stdin a JSON string (<=10 KB) so newlines survive the text form fields.
	files: v.optional(
		v.pipe(
			v.string(),
			v.maxLength(8 * 1024 * 1024 + 512 * 1024),
			v.check((text) => parseProjectFiles(text) !== null),
			v.transform((text) => (text.trim() === '' ? undefined : (parseProjectFiles(text) as Record<string, string>))),
		),
	),
	argv: v.optional(
		v.pipe(
			v.string(),
			v.maxLength(64 * 1024),
			v.check((text) => parseArgv(text) !== null),
			v.transform((text) => parseArgv(text) as string[]),
		),
	),
	stdin: v.optional(
		v.pipe(
			v.string(),
			v.maxLength(64 * 1024),
			v.check((text) => parseStdin(text) !== null),
			v.transform((text) => parseStdin(text) as string),
		),
	),
	// Demo main for library-style edit steps, same JSON-string encoding as
	// stdin so newlines survive the text form field. Absent/empty means none.
	demoMain: v.optional(
		v.pipe(
			v.string(),
			v.maxLength(64 * 1024),
			v.check((text) => parseDemoMain(text) !== null),
			v.transform((text) => {
				const parsed = parseDemoMain(text);
				// EditStep always sends demoMain (JSON.stringify('') when not using a
				// demo): parsed ''/whitespace means absent, not a real demo main.
				return parsed === null || parsed.trim() === '' ? undefined : parsed;
			}),
		),
	),
});

export const runCode = form(runInputSchema, async (data) => {
	assertLoopbackRequest(requestClientAddress());
	return runProfile(data.profile as ProfileName, { code: data.code, testFiles: data.testFiles, files: data.files, argv: data.argv, stdin: data.stdin, demoMain: data.demoMain });
});

export const runnerStatus = query(async () => {
	try {
		assertLoopbackRequest(requestClientAddress());
		return { kind: 'local' as const, profiles: await statusProfiles() };
	} catch (e) {
		if ((e as { status?: unknown })?.status === 403) return { kind: 'loopback-only' as const };
		throw e;
	}
});

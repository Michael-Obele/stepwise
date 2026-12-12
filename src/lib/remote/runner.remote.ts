import { form, query } from '$app/server';
import * as v from 'valibot';
import { assertLoopbackRequest } from '../runner/loopback';
import { runProfile, statusProfiles } from '../runner/profiles';
import type { ProfileName } from '../runner/profiles';

const MAX_FILE = 1024 * 1024;
const MAX_FILES = 50;
const MAX_TOTAL = 2 * 1024 * 1024;
const MAX_CODE_BASE64 = 1_400_000;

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
			if (key.startsWith('/') || key.split('/').includes('..')) return null;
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
});

export const runCode = form(runInputSchema, async (data) => {
	assertLoopbackRequest();
	return runProfile(data.profile as ProfileName, { code: data.code, testFiles: data.testFiles });
});

export const runnerStatus = query(async () => {
	assertLoopbackRequest();
	return statusProfiles();
});

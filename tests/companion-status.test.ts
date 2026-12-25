import { afterEach, describe, expect, test } from 'bun:test';
import {
	companionProbeCandidates,
	companionStatusDetail,
	companionStatusDotClass,
	companionStatusPhrase,
	mapCompanionStatusKind,
	probeCompanionStatus,
	shouldWriteCompanionStatus,
	type CompanionHealthKind,
	type CompanionVerifyKind,
} from '../src/lib/runner/clientRun';

const healthKinds: CompanionHealthKind[] = ['ok', 'origin-not-allowed', 'unreachable'];
const verifyKinds: Array<CompanionVerifyKind | null> = [
	'ok',
	'unauthorized',
	'no-token',
	'origin-not-allowed',
	'outdated',
	'unreachable',
	null,
];

describe('mapCompanionStatusKind health-fail precedence', () => {
	test('origin-not-allowed health wins over every verify kind', () => {
		for (const verify of verifyKinds) {
			expect(mapCompanionStatusKind('origin-not-allowed', verify)).toBe('origin-not-allowed');
		}
	});

	test('unreachable health wins over every verify kind', () => {
		for (const verify of verifyKinds) {
			expect(mapCompanionStatusKind('unreachable', verify)).toBe('unreachable');
		}
	});
});

describe('mapCompanionStatusKind ok health', () => {
	test('maps every verify kind', () => {
		expect(mapCompanionStatusKind('ok', 'ok')).toBe('ok');
		expect(mapCompanionStatusKind('ok', 'unauthorized')).toBe('token-rejected');
		expect(mapCompanionStatusKind('ok', 'outdated')).toBe('outdated');
		expect(mapCompanionStatusKind('ok', 'no-token')).toBe('no-token');
		expect(mapCompanionStatusKind('ok', 'origin-not-allowed')).toBe('origin-not-allowed');
		expect(mapCompanionStatusKind('ok', 'unreachable')).toBe('unreachable');
	});

	test('null verify (never ran) maps to unknown', () => {
		expect(mapCompanionStatusKind('ok', null)).toBe('unknown');
		expect(mapCompanionStatusKind('ok')).toBe('unknown');
	});

	test('all health x verify pairs return a known kind', () => {
		const known = ['unknown', 'no-token', 'unreachable', 'origin-not-allowed', 'outdated', 'token-rejected', 'ok'];
		for (const health of healthKinds) {
			for (const verify of verifyKinds) {
				expect(known).toContain(mapCompanionStatusKind(health, verify));
			}
		}
	});
});

describe('companionStatusPhrase', () => {
	test('exact phrases', () => {
		expect(companionStatusPhrase('ok')).toBe('connected');
		expect(companionStatusPhrase('no-token')).toBe('no token saved');
		expect(companionStatusPhrase('unreachable')).toBe('not reachable');
		expect(companionStatusPhrase('origin-not-allowed')).toBe('origin blocked');
		expect(companionStatusPhrase('outdated')).toBe('update needed');
		expect(companionStatusPhrase('token-rejected')).toBe('token rejected');
		expect(companionStatusPhrase('unknown')).toBe('checking\u2026');
	});

	test('at most four words after the colon', () => {
		for (const kind of [...healthKinds.map((h) => mapCompanionStatusKind(h, 'ok')), 'no-token', 'outdated', 'token-rejected', 'unknown'] as const) {
			const summary = 'Companion: ' + companionStatusPhrase(kind);
			expect(summary.slice('Companion: '.length).trim().split(/\s+/).length).toBeLessThanOrEqual(4);
		}
	});
});

describe('companionStatusDotClass', () => {
	test('ok emerald, unknown neutral, problems amber', () => {
		expect(companionStatusDotClass('ok')).toBe('bg-emerald-500');
		expect(companionStatusDotClass('unknown')).toBe('bg-neutral-400');
		for (const kind of ['no-token', 'unreachable', 'origin-not-allowed', 'outdated', 'token-rejected'] as const) {
			expect(companionStatusDotClass(kind)).toBe('bg-amber-500');
		}
	});
});

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

/** Route stubbed fetches by URL prefix; an unmatched URL throws like a down host. */
function stubFetchRoutes(
	routes: Record<string, (url: string) => Response | Promise<Response>>,
): string[] {
	const calls: string[] = [];
	globalThis.fetch = (async (input: unknown) => {
		const url = String(input);
		calls.push(url);
		for (const [prefix, handler] of Object.entries(routes)) {
			if (url.startsWith(prefix)) return handler(url);
		}
		throw new TypeError('fetch failed: ' + url);
	}) as typeof fetch;
	return calls;
}

describe('companionProbeCandidates', () => {
	test('saved loopback first, then localhost, public page host excluded', () => {
		expect(companionProbeCandidates('http://127.0.0.1:18923', 'stepws.netlify.app')).toEqual([
			'http://127.0.0.1:18923',
			'http://localhost:18923',
		]);
	});

	test('saved https tunnel stays first and is the only https candidate', () => {
		const candidates = companionProbeCandidates(
			'https://abc123.trycloudflare.com',
			'stepws.netlify.app',
		);
		expect(candidates).toEqual([
			'https://abc123.trycloudflare.com',
			'http://127.0.0.1:18923',
			'http://localhost:18923',
		]);
		expect(candidates.filter((url) => url.startsWith('https://'))).toHaveLength(1);
	});

	test('saved LAN address first, private LAN page host added last', () => {
		expect(companionProbeCandidates('http://192.168.0.125:18977', '192.168.0.125')).toEqual([
			'http://192.168.0.125:18977',
			'http://127.0.0.1:18923',
			'http://localhost:18923',
			'http://192.168.0.125:18923',
		]);
	});

	test('empty saved address starts at loopback', () => {
		expect(companionProbeCandidates('', 'localhost')).toEqual([
			'http://127.0.0.1:18923',
			'http://localhost:18923',
		]);
	});

	test('dedupes case-insensitively and strips trailing slashes', () => {
		expect(companionProbeCandidates('http://localhost:18923/', 'stepws.netlify.app')).toEqual([
			'http://localhost:18923',
			'http://127.0.0.1:18923',
		]);
		expect(companionProbeCandidates('HTTP://127.0.0.1:18923', '')).toEqual([
			'HTTP://127.0.0.1:18923',
			'http://localhost:18923',
		]);
	});

	test('public page hostname is never a candidate; private LAN is', () => {
		expect(
			companionProbeCandidates('', 'stepws.netlify.app').some((url) =>
				url.includes('stepws.netlify.app'),
			),
		).toBe(false);
		expect(companionProbeCandidates('', '10.0.0.5')).toContain('http://10.0.0.5:18923');
		expect(companionProbeCandidates('', 'my-pc.local')).toContain('http://my-pc.local:18923');
		expect(companionProbeCandidates('', '172.32.0.1')).not.toContain('http://172.32.0.1:18923');
	});
});

describe('probeCompanionStatus', () => {
	test('saved address down, loopback ok: connected at fallback and names the saved address', async () => {
		stubFetchRoutes({
			'http://127.0.0.1:18923': (url) =>
				url.endsWith('/health')
					? jsonResponse({ ok: true, profiles: ['go-run'], demoMain: true })
					: jsonResponse({ ok: true, profiles: ['go-run'] }),
		});
		const result = await probeCompanionStatus({
			savedBaseUrl: 'http://127.0.0.1:18977',
			pageHostname: 'localhost',
			token: 'token-1234567890',
		});
		expect(result.kind).toBe('ok');
		expect(result.url).toBe('http://127.0.0.1:18923');
		expect(result.savedUrl).toBe('http://127.0.0.1:18977');
		expect(companionStatusDetail(result)).toBe(
			'Connected at http://127.0.0.1:18923. Your saved address http://127.0.0.1:18977 did not answer.',
		);
	});

	test('origin refusal stops the probe and reports the url with the page origin', async () => {
		const calls = stubFetchRoutes({
			'http://127.0.0.1:18923': () =>
				jsonResponse({ error: 'origin-not-allowed', message: 'Origin is not allowed.' }, 403),
		});
		const result = await probeCompanionStatus({
			savedBaseUrl: 'http://127.0.0.1:18977',
			pageHostname: 'localhost',
			pageOrigin: 'http://localhost:5175',
			token: 'token-1234567890',
		});
		expect(result.kind).toBe('origin-not-allowed');
		expect(result.url).toBe('http://127.0.0.1:18923');
		expect(result.origin).toBe('http://localhost:5175');
		expect(companionStatusDetail(result)).toBe(
			'Origin http://localhost:5175 is not allowed at http://127.0.0.1:18923. Pair from this site to save this origin automatically, or add it to allowedOrigins and restart. Your saved address http://127.0.0.1:18977 did not answer.',
		);
		expect(calls).toHaveLength(2);
	});

	test('origin in the response body wins over the page origin', async () => {
		stubFetchRoutes({
			'http://127.0.0.1:18923': () =>
				jsonResponse(
					{
						error: 'origin-not-allowed',
						message: 'Origin http://tunnel.example is not in allowedOrigins in /tmp/companion.json',
						origin: 'http://tunnel.example',
					},
					403,
				),
		});
		const result = await probeCompanionStatus({
			savedBaseUrl: 'http://127.0.0.1:18923',
			pageHostname: 'localhost',
			pageOrigin: 'http://localhost:5175',
			token: null,
		});
		expect(result.kind).toBe('origin-not-allowed');
		expect(result.origin).toBe('http://tunnel.example');
	});

	test('token rejection is reported with the address that answered', async () => {
		stubFetchRoutes({
			'http://127.0.0.1:18923': (url) =>
				url.endsWith('/health')
					? jsonResponse({ ok: true, profiles: [], demoMain: true })
					: jsonResponse({ error: 'unauthorized' }, 401),
		});
		const result = await probeCompanionStatus({
			savedBaseUrl: 'http://127.0.0.1:18923',
			pageHostname: 'localhost',
			token: 'bad-token',
		});
		expect(result.kind).toBe('token-rejected');
		expect(result.url).toBe('http://127.0.0.1:18923');
		expect(companionStatusDetail(result)).toBe(
			'Token rejected at http://127.0.0.1:18923. Paste the token from the companion terminal again.',
		);
	});

	test('all candidates unreachable reports the saved address', async () => {
		stubFetchRoutes({});
		const result = await probeCompanionStatus({
			savedBaseUrl: 'http://127.0.0.1:18977',
			pageHostname: 'localhost',
			token: null,
		});
		expect(result.kind).toBe('unreachable');
		expect(result.url).toBe('http://127.0.0.1:18977');
		expect(companionStatusDetail(result)).toBe(
			'Not reachable at http://127.0.0.1:18977. Is it running?',
		);
	});

	test('empty saved address reports the loopback candidate when nothing answers', async () => {
		stubFetchRoutes({});
		const result = await probeCompanionStatus({
			savedBaseUrl: '',
			pageHostname: 'localhost',
			token: null,
		});
		expect(result.kind).toBe('unreachable');
		expect(result.url).toBe('http://127.0.0.1:18923');
	});

	test('saved https tunnel answering stops before loopback', async () => {
		const calls = stubFetchRoutes({
			'https://abc123.trycloudflare.com': (url) =>
				url.endsWith('/health') ? jsonResponse({ ok: true, profiles: [], demoMain: false }) : jsonResponse({}),
		});
		const result = await probeCompanionStatus({
			savedBaseUrl: 'https://abc123.trycloudflare.com',
			pageHostname: 'stepws.netlify.app',
			token: 'token-1234567890',
		});
		expect(result.kind).toBe('outdated');
		expect(result.url).toBe('https://abc123.trycloudflare.com');
		expect(calls).toHaveLength(1);
	});

	test('no token at a reachable companion maps to no-token', async () => {
		stubFetchRoutes({
			'http://127.0.0.1:18923': () =>
				jsonResponse({ ok: true, profiles: ['go-run'], demoMain: true }),
		});
		const result = await probeCompanionStatus({
			savedBaseUrl: 'http://127.0.0.1:18923',
			pageHostname: 'localhost',
			token: null,
		});
		expect(result.kind).toBe('no-token');
		expect(result.url).toBe('http://127.0.0.1:18923');
	});
});

describe('companionStatusDetail', () => {
	test('names the fallback only when the address differs from the saved one', () => {
		expect(
			companionStatusDetail({
				kind: 'ok',
				url: 'http://127.0.0.1:18923',
				savedUrl: 'http://127.0.0.1:18923',
			}),
		).toBe('Connected at http://127.0.0.1:18923.');
		expect(
			companionStatusDetail({
				kind: 'ok',
				url: 'http://127.0.0.1:18923',
				savedUrl: 'https://old-tunnel.example',
			}),
		).toBe(
			'Connected at http://127.0.0.1:18923. Your saved address https://old-tunnel.example did not answer.',
		);
	});

	test('unreachable without a url names the saved address', () => {
		expect(
			companionStatusDetail({ kind: 'unreachable', url: null, savedUrl: 'http://10.0.0.2:18923' }),
		).toBe('Not reachable at http://10.0.0.2:18923. Is it running?');
	});

	test('origin detail without an origin stays plain', () => {
		expect(
			companionStatusDetail({ kind: 'origin-not-allowed', url: 'http://127.0.0.1:18923' }),
		).toBe(
			'Origin is not allowed at http://127.0.0.1:18923. Pair from this site to save this origin automatically, or add it to allowedOrigins and restart.',
		);
	});

	test('uses no em dash or en dash punctuation', () => {
		for (const kind of [
			'ok',
			'no-token',
			'unreachable',
			'origin-not-allowed',
			'outdated',
			'token-rejected',
			'unknown',
		] as const) {
			const detail = companionStatusDetail({
				kind,
				url: 'http://127.0.0.1:18923',
				origin: 'http://localhost:5175',
				savedUrl: 'http://127.0.0.1:18977',
			});
			expect(detail).not.toContain('\u2014');
			expect(detail).not.toContain('\u2013');
		}
	});
});

describe('probe token-check timeout', () => {
	test('a stalled /pair-verify times out instead of hanging the probe', async () => {
		globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
			const url = String(input);
			if (url.endsWith('/health')) {
				return jsonResponse({ ok: true, profiles: [], demoMain: true });
			}
			return await new Promise<Response>((_resolve, reject) => {
				const signal = init?.signal;
				if (!signal) return; // no timeout passed: the test times out on purpose
				if (signal.aborted) reject(new DOMException('aborted', 'AbortError'));
				else signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
			});
		}) as typeof fetch;
		const started = Date.now();
		const result = await probeCompanionStatus({
			savedBaseUrl: 'http://127.0.0.1:18923',
			pageHostname: 'localhost',
			token: 'token-1234567890',
			timeoutMs: 50,
		});
		expect(Date.now() - started).toBeLessThan(2000);
		expect(result.kind).toBe('unreachable');
		expect(result.answered).toBe(true);
		expect(companionStatusDetail(result)).toBe(
			'The companion answered at http://127.0.0.1:18923, but the token check failed there. Check the token and try again.',
		);
	});
});

describe('shouldWriteCompanionStatus', () => {
	test('a saved-only failure does not clobber a working fallback', () => {
		expect(
			shouldWriteCompanionStatus(
				{ kind: 'ok', url: 'http://127.0.0.1:18923' },
				{ kind: 'unreachable', url: 'http://127.0.0.1:18977' },
			),
		).toBe(false);
		expect(
			shouldWriteCompanionStatus(
				{ kind: 'ok', url: 'http://127.0.0.1:18923' },
				{ kind: 'origin-not-allowed', url: 'http://127.0.0.1:18977' },
			),
		).toBe(false);
	});

	test('an ok result always wins', () => {
		expect(
			shouldWriteCompanionStatus(
				{ kind: 'ok', url: 'http://127.0.0.1:18923' },
				{ kind: 'ok', url: 'http://127.0.0.1:18977' },
			),
		).toBe(true);
	});

	test('a failure at the same address is written', () => {
		expect(
			shouldWriteCompanionStatus(
				{ kind: 'ok', url: 'http://127.0.0.1:18923/' },
				{ kind: 'unreachable', url: 'http://127.0.0.1:18923' },
			),
		).toBe(true);
	});

	test('any result replaces a non-ok status', () => {
		expect(
			shouldWriteCompanionStatus(
				{ kind: 'unreachable', url: 'http://127.0.0.1:18977' },
				{ kind: 'unreachable', url: 'http://127.0.0.1:18977' },
			),
		).toBe(true);
		expect(
			shouldWriteCompanionStatus(
				{ kind: 'unknown', url: null },
				{ kind: 'no-token', url: 'http://127.0.0.1:18923' },
			),
		).toBe(true);
	});
});

describe('companionStatusDetail fallback and token-check copy', () => {
	test('origin-not-allowed includes the saved-address note', () => {
		expect(
			companionStatusDetail({
				kind: 'origin-not-allowed',
				url: 'http://127.0.0.1:18923',
				origin: 'http://localhost:5175',
				savedUrl: 'http://127.0.0.1:18977',
			}),
		).toBe(
			'Origin http://localhost:5175 is not allowed at http://127.0.0.1:18923. Pair from this site to save this origin automatically, or add it to allowedOrigins and restart. Your saved address http://127.0.0.1:18977 did not answer.',
		);
	});

	test('an unreachable token check says the companion answered', () => {
		expect(
			companionStatusDetail({
				kind: 'unreachable',
				url: 'http://127.0.0.1:18923',
				savedUrl: 'http://127.0.0.1:18923',
				answered: true,
			}),
		).toBe(
			'The companion answered at http://127.0.0.1:18923, but the token check failed there. Check the token and try again.',
		);
	});

	test('a plain unreachable still asks whether it is running', () => {
		expect(
			companionStatusDetail({
				kind: 'unreachable',
				url: 'http://127.0.0.1:18923',
				savedUrl: 'http://127.0.0.1:18923',
			}),
		).toBe('Not reachable at http://127.0.0.1:18923. Is it running?');
	});
});

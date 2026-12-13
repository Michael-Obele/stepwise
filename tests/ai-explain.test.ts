import { describe, expect, test } from 'bun:test';
import {
	AI_CONFIG_KEY,
	AI_KEY_KEY,
	buildExplainMessages,
	clearAiConfig,
	extractStepContext,
	fetchExplain,
	loadAiConfig,
	loadAiKey,
	mergeLoadedAiField,
	saveAiConfig,
	saveAiKey,
	testConnection,
	validateAiAnswerRecord,
	validateBaseUrl,
	type AiConfig,
	type AiStorage,
	type ChatMessage
} from '../src/lib/ai/explain';

class StubStorage implements AiStorage {
	values = new Map<string, string>();
	getItem(key: string): string | null {
		return this.values.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.values.set(key, value);
	}
	removeItem(key: string): void {
		this.values.delete(key);
	}
}

class ThrowingStorage implements AiStorage {
	getItem(_key: string): string | null {
		throw new Error('storage unavailable');
	}
	setItem(_key: string, _value: string): void {
		throw new Error('storage unavailable');
	}
	removeItem(_key: string): void {
		throw new Error('storage unavailable');
	}
}

function jsonResponse(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' }
	});
}

function textResponse(status: number, body: string): Response {
	return new Response(body, {
		status,
		headers: { 'content-type': 'text/plain' }
	});
}

const baseConfig: AiConfig = { baseUrl: 'https://api.example.com/v1', model: 'test-model', instructions: '' };

async function thrownMessage(promise: Promise<unknown>): Promise<string> {
	try {
		await promise;
	} catch (err) {
		return err instanceof Error ? err.message : String(err);
	}
	throw new Error('expected the promise to throw');
}

describe('validateBaseUrl', () => {
	test('accepts https and strips trailing slashes', () => {
		expect(validateBaseUrl('https://api.openai.com/v1/')).toBe('https://api.openai.com/v1');
		expect(validateBaseUrl('  https://api.example.com/v1//  ')).toBe('https://api.example.com/v1');
		expect(validateBaseUrl('https://api.example.com/')).toBe('https://api.example.com');
	});

	test('accepts http only on localhost', () => {
		expect(validateBaseUrl('http://localhost:11434')).toBe('http://localhost:11434');
		expect(validateBaseUrl('http://127.0.0.1:1234/v1/')).toBe('http://127.0.0.1:1234/v1');
		expect(validateBaseUrl('http://[::1]:1234/v1')).toBe('http://[::1]:1234/v1');
	});

	test('rejects plain http on a remote host', () => {
		expect(() => validateBaseUrl('http://api.example.com/v1')).toThrow(
			'For safety, the address must use https (http is allowed only on this computer\'s localhost).'
		);
	});

	test('rejects credentials in the address', () => {
		expect(() => validateBaseUrl('https://user:pass@api.example.com/v1')).toThrow();
		expect(() => validateBaseUrl('https://user@api.example.com/v1')).toThrow();
	});

	test('rejects garbage and fragments', () => {
		expect(() => validateBaseUrl('not a url')).toThrow('Enter a full address like https://api.openai.com/v1');
		expect(() => validateBaseUrl('api.openai.com/v1')).toThrow(
			'Enter a full address like https://api.openai.com/v1'
		);
		expect(() => validateBaseUrl('')).toThrow('Enter a full address like https://api.openai.com/v1');
		expect(() => validateBaseUrl('https://api.example.com/v1#frag')).toThrow();
	});

	test('rejects look-alike localhost and unsafe hosts over http', () => {
		expect(() => validateBaseUrl('http://0.0.0.0')).toThrow();
		expect(() => validateBaseUrl('http://localhost.evil.com')).toThrow();
		expect(() => validateBaseUrl('http://localhost@evil.com')).toThrow();
	});

	test('rejects a port overflow', () => {
		expect(() => validateBaseUrl('https://api.example.com:99999/v1')).toThrow();
	});

	test('normalizes an uppercase scheme and host', () => {
		expect(validateBaseUrl('HTTPS://API.EXAMPLE.COM/v1/')).toBe('https://api.example.com/v1');
	});
});

describe('extractStepContext', () => {
	test('edit steps include learner fields and exclude hidden fields', () => {
		const context = extractStepContext({
			type: 'edit',
			lang: 'python',
			say: 'SENTINEL_SAY',
			task: 'SENTINEL_TASK',
			starter: 'SENTINEL_STARTER_CODE',
			solution: 'SENTINEL_SOLUTION',
			tests: [{ name: 'SENTINEL_TEST_NAME', files: { 'main.py': 'SENTINEL_TEST_CODE' } }]
		});
		expect(context).toContain('Type: edit');
		expect(context).toContain('SENTINEL_SAY');
		expect(context).toContain('SENTINEL_TASK');
		expect(context).toContain('SENTINEL_STARTER_CODE');
		expect(context).not.toContain('SENTINEL_SOLUTION');
		expect(context).not.toContain('SENTINEL_TEST_NAME');
		expect(context).not.toContain('SENTINEL_TEST_CODE');
	});

	test('files edit steps include starter files and exclude hidden files', () => {
		const context = extractStepContext({
			type: 'edit',
			lang: 'go',
			say: 'Intro text',
			task: 'Do the task',
			starterFiles: { 'main.go': 'SENTINEL_STARTER_FILE' },
			solutionFiles: { 'main.go': 'SENTINEL_SOLUTION_FILE' },
			tests: []
		});
		expect(context).toContain('SENTINEL_STARTER_FILE');
		expect(context).not.toContain('SENTINEL_SOLUTION_FILE');
	});

	test('fill steps exclude blank answers, choices, feedback, and expected output', () => {
		const context = extractStepContext({
			type: 'fill',
			say: 'Fill the blanks',
			code: 'x = {{blank-1}} SENTINEL_CODE',
			expectedOutput: 'SENTINEL_EXPECTED',
			blanks: [
				{ id: 'blank-1', choices: ['SENTINEL_BLANK_CHOICE'], answerIndex: 0, why: 'SENTINEL_BLANK_WHY' }
			]
		});
		expect(context).toContain('SENTINEL_CODE');
		expect(context).not.toContain('SENTINEL_EXPECTED');
		expect(context).not.toContain('SENTINEL_BLANK_CHOICE');
		expect(context).not.toContain('SENTINEL_BLANK_WHY');
	});

	test('predict steps exclude answer index and feedback text', () => {
		const context = extractStepContext({
			type: 'predict',
			lang: 'python',
			say: 'What happens?',
			code: 'SENTINEL_PREDICT_CODE',
			question: 'SENTINEL_QUESTION',
			choices: ['SENTINEL_CHOICE_A', 'SENTINEL_CHOICE_B'],
			answerIndex: 1,
			whyChosen: 'SENTINEL_WHY_CHOSEN',
			whyOthers: ['SENTINEL_WHY_OTHER']
		});
		expect(context).toContain('SENTINEL_PREDICT_CODE');
		expect(context).toContain('SENTINEL_QUESTION');
		expect(context).not.toContain('SENTINEL_WHY_CHOSEN');
		expect(context).not.toContain('SENTINEL_WHY_OTHER');
		expect(context).not.toContain('answerIndex');
	});

	test('quiz steps exclude feedback text', () => {
		const context = extractStepContext({
			type: 'quiz',
			say: 'Checking in',
			question: 'SENTINEL_QUIZ_QUESTION',
			choices: ['One', 'Two'],
			answerIndex: 0,
			whyChosen: 'SENTINEL_QUIZ_WHY',
			whyOthers: ['SENTINEL_QUIZ_OTHER']
		});
		expect(context).toContain('SENTINEL_QUIZ_QUESTION');
		expect(context).not.toContain('SENTINEL_QUIZ_WHY');
		expect(context).not.toContain('SENTINEL_QUIZ_OTHER');
	});

	test('match steps include left items and options but exclude pair answers', () => {
		const context = extractStepContext({
			type: 'match',
			say: 'Match them up',
			question: 'SENTINEL_MATCH_QUESTION',
			pairs: [
				{ left: 'SENTINEL_LEFT_A', right: 'SENTINEL_RIGHT_A' },
				{ left: 'SENTINEL_LEFT_B', right: 'SENTINEL_RIGHT_B' }
			],
			options: ['SENTINEL_OPTION_A', 'SENTINEL_OPTION_B']
		});
		expect(context).toContain('SENTINEL_MATCH_QUESTION');
		expect(context).toContain('SENTINEL_LEFT_A');
		expect(context).toContain('SENTINEL_LEFT_B');
		expect(context).toContain('SENTINEL_OPTION_A');
		expect(context).not.toContain('SENTINEL_RIGHT_A');
		expect(context).not.toContain('SENTINEL_RIGHT_B');
	});

	test('trace steps include code and choices but exclude frames and probe code', () => {
		const context = extractStepContext({
			type: 'trace',
			say: 'Trace it',
			code: 'SENTINEL_TRACE_CODE',
			question: 'SENTINEL_TRACE_QUESTION',
			choices: ['SENTINEL_TRACE_CHOICE_A', 'SENTINEL_TRACE_CHOICE_B'],
			frames: [{ output: 'SENTINEL_FRAME_OUTPUT' }],
			probeCode: 'SENTINEL_PROBE_CODE'
		});
		expect(context).toContain('SENTINEL_TRACE_CODE');
		expect(context).toContain('SENTINEL_TRACE_QUESTION');
		expect(context).toContain('SENTINEL_TRACE_CHOICE_A');
		expect(context).not.toContain('SENTINEL_FRAME_OUTPUT');
		expect(context).not.toContain('SENTINEL_PROBE_CODE');
	});
});

describe('buildExplainMessages', () => {
	test('caps long context with a truncated marker', () => {
		const messages = buildExplainMessages({
			trackTitle: 'Python',
			lessonTitle: 'Loops',
			stepType: 'predict',
			contextText: 'x'.repeat(9000)
		});
		const user = messages.find((m) => m.role === 'user');
		expect(user?.content).toContain('[truncated]');
		expect(user?.content).toContain('x'.repeat(8000));
		expect(user?.content).not.toContain('x'.repeat(8001));
	});

	test('uses the default question and includes lesson details', () => {
		const messages = buildExplainMessages({
			trackTitle: 'Python',
			lessonTitle: 'Loops',
			stepType: 'showCode',
			contextText: 'some context'
		});
		const user = messages.find((m) => m.role === 'user');
		expect(user?.content).toContain('Explain this step in plain words for a beginner.');
		expect(user?.content).toContain('Python');
		expect(user?.content).toContain('Loops');
		expect(user?.content).toContain('showCode');
		expect(messages[0].role).toBe('system');
	});

	test('appends learner instructions capped at 1000 chars', () => {
		const messages = buildExplainMessages({
			trackTitle: 'Python',
			lessonTitle: 'Loops',
			stepType: 'showCode',
			contextText: 'ctx',
			instructions: 'y'.repeat(1500)
		});
		const system = messages.find((m) => m.role === 'system');
		expect(system?.content).toContain('Learner instructions: ' + 'y'.repeat(1000));
		expect(system?.content).not.toContain('y'.repeat(1001));
	});

	test('caps a long custom question', () => {
		const messages = buildExplainMessages({
			trackTitle: 'T',
			lessonTitle: 'L',
			stepType: 'say',
			contextText: 'ctx',
			question: 'q'.repeat(2000)
		});
		const user = messages.find((m) => m.role === 'user');
		expect(user?.content).toContain('q'.repeat(1000));
		expect(user?.content).not.toContain('q'.repeat(1001));
	});
});

describe('mergeLoadedAiField', () => {
	test('saved value wins for an untouched field', () => {
		expect(mergeLoadedAiField('saved-model', '', false)).toBe('saved-model');
	});

	test('a dirtied field keeps what the user typed', () => {
		expect(mergeLoadedAiField('saved-model', 'typed-model', true)).toBe('typed-model');
	});

	test('with no saved value the current value is kept', () => {
		expect(mergeLoadedAiField(undefined, 'https://api.openai.com/v1', false)).toBe('https://api.openai.com/v1');
		expect(mergeLoadedAiField(undefined, '', false)).toBe('');
	});
});

describe('validateAiAnswerRecord', () => {
	test('accepts a valid record at the caps', () => {
		expect(validateAiAnswerRecord({ q: 'why?', a: 'because', at: 123 })).toEqual({ q: 'why?', a: 'because', at: 123 });
		expect(validateAiAnswerRecord({ q: '', a: 'x'.repeat(20000), at: 0 })).toEqual({ q: '', a: 'x'.repeat(20000), at: 0 });
		expect(validateAiAnswerRecord({ q: 'q'.repeat(1000), a: 'a', at: 1 })?.q.length).toBe(1000);
	});

	test('rejects oversize fields instead of truncating them', () => {
		expect(validateAiAnswerRecord({ q: 'q'.repeat(1001), a: 'a', at: 1 })).toBeNull();
		expect(validateAiAnswerRecord({ q: 'q', a: 'a'.repeat(20001), at: 1 })).toBeNull();
	});

	test('rejects wrong types and corrupt shapes', () => {
		expect(validateAiAnswerRecord(null)).toBeNull();
		expect(validateAiAnswerRecord(undefined)).toBeNull();
		expect(validateAiAnswerRecord('nope')).toBeNull();
		expect(validateAiAnswerRecord([1, 2])).toBeNull();
		expect(validateAiAnswerRecord({ q: 1, a: 'a', at: 1 })).toBeNull();
		expect(validateAiAnswerRecord({ q: 'q', a: 2, at: 1 })).toBeNull();
		expect(validateAiAnswerRecord({ q: 'q', a: 'a', at: 'now' })).toBeNull();
		expect(validateAiAnswerRecord({ q: 'q', a: 'a' })).toBeNull();
		expect(validateAiAnswerRecord({ q: 'q', a: '', at: 1 })).toBeNull();
		expect(validateAiAnswerRecord({ q: 'q', a: 'a', at: Number.NaN })).toBeNull();
		expect(validateAiAnswerRecord({ q: 'q', a: 'a', at: -1 })).toBeNull();
	});
});

describe('storage', () => {
	test('round-trips config and key separately, and clear removes both', () => {
		const storage = new StubStorage();
		saveAiConfig({ baseUrl: 'https://api.example.com/v1', model: 'm1', instructions: 'be brief' }, storage);
		saveAiKey('sk-secret-123', storage);
		expect(loadAiConfig(storage)).toEqual({
			baseUrl: 'https://api.example.com/v1',
			model: 'm1',
			instructions: 'be brief'
		});
		expect(loadAiKey(storage)).toBe('sk-secret-123');
		const storedConfig = storage.getItem(AI_CONFIG_KEY) ?? '';
		expect(storedConfig).not.toContain('sk-secret-123');
		expect(storage.getItem(AI_KEY_KEY)).toBe('sk-secret-123');
		clearAiConfig(storage);
		expect(storage.getItem(AI_CONFIG_KEY)).toBeNull();
		expect(storage.getItem(AI_KEY_KEY)).toBeNull();
		expect(loadAiConfig(storage)).toEqual({
			baseUrl: 'https://api.openai.com/v1',
			model: '',
			instructions: ''
		});
		expect(loadAiKey(storage)).toBe('');
	});

	test('returns false and falls back to defaults when storage throws', () => {
		const storage = new ThrowingStorage();
		expect(
			saveAiConfig({ baseUrl: 'https://api.example.com/v1', model: 'm1', instructions: '' }, storage)
		).toBe(false);
		expect(saveAiKey('sk-secret-123', storage)).toBe(false);
		expect(clearAiConfig(storage)).toBe(false);
		expect(loadAiConfig(storage)).toEqual({
			baseUrl: 'https://api.openai.com/v1',
			model: '',
			instructions: ''
		});
		expect(loadAiKey(storage)).toBe('');
	});

	test('reports success when storage works', () => {
		const storage = new StubStorage();
		expect(
			saveAiConfig({ baseUrl: 'https://api.example.com/v1', model: 'm1', instructions: '' }, storage)
		).toBe(true);
		expect(saveAiKey('sk-secret-123', storage)).toBe(true);
		expect(clearAiConfig(storage)).toBe(true);
	});
});

describe('fetchExplain', () => {
	const messages: ChatMessage[] = [{ role: 'user', content: 'hi' }];

	test('returns text content and sends the SDK request to /chat/completions with auth', async () => {
		let seenUrl = '';
		let seenAuth = '';
		let seenBody: Record<string, unknown> = {};
		const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
			seenUrl = String(url);
			seenAuth = new Headers(init?.headers).get('authorization') ?? '';
			seenBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
			return jsonResponse(200, { choices: [{ message: { content: 'A plain explanation.' } }] });
		}) as unknown as typeof fetch;
		const result = await fetchExplain({ config: baseConfig, key: 'sk-secret-123', messages, fetchFn });
		expect(result).toBe('A plain explanation.');
		expect(seenUrl.endsWith('/chat/completions')).toBe(true);
		expect(seenAuth.startsWith('Bearer ')).toBe(true);
		expect(seenBody.model).toBe('test-model');
		expect(seenBody.messages).toEqual(messages);
		expect(seenBody.temperature).toBe(0.3);
		expect(seenBody).not.toHaveProperty('max_tokens');
		expect(seenBody).not.toHaveProperty('maxOutputTokens');
	});

	test('joins array content parts via the SDK provider', async () => {
		const fetchFn = (async () =>
			jsonResponse(200, {
				choices: [{ message: { content: [{ type: 'text', text: 'Hello ' }, { type: 'text', text: 'world' }] } }]
			})) as unknown as typeof fetch;
		const result = await fetchExplain({ config: baseConfig, key: 'sk-secret-123', messages, fetchFn });
		expect(result).toBe('Hello world');
	});

	test('maps a 401 provider message and never includes the key', async () => {
		const fetchFn = (async () =>
			jsonResponse(401, { error: { message: 'bad key sk-secret-123 rejected' } })) as unknown as typeof fetch;
		const message = await thrownMessage(
			fetchExplain({ config: baseConfig, key: 'sk-secret-123', messages, fetchFn })
		);
		expect(message).toContain('bad key');
		expect(message).toContain('[redacted]');
		expect(message).not.toContain('sk-secret-123');
	});

	test('maps status codes when no provider message is parseable', async () => {
		const make = (status: number) =>
			(async () => textResponse(status, 'not json at all')) as unknown as typeof fetch;
		expect(
			await thrownMessage(fetchExplain({ config: baseConfig, key: 'k', messages, fetchFn: make(401) }))
		).toBe('The AI address rejected the key. Check the key and try again. Check the key belongs to this address and was pasted without extra characters.');
		expect(
			await thrownMessage(fetchExplain({ config: baseConfig, key: 'k', messages, fetchFn: make(404) }))
		).toBe('Model or address not found. Check the model name and address.');
		expect(
			await thrownMessage(fetchExplain({ config: baseConfig, key: 'k', messages, fetchFn: make(429) }))
		).toBe('The AI provider rate limited the request. Wait and try again.');
		expect(
			await thrownMessage(fetchExplain({ config: baseConfig, key: 'k', messages, fetchFn: make(500) }))
		).toBe('AI request failed (HTTP 500).');
	});

	test('caps provider text at the storage limit', async () => {
		const fetchFn = (async () =>
			jsonResponse(200, { choices: [{ message: { content: 'x'.repeat(25_000) } }] })) as unknown as typeof fetch;
		const result = await fetchExplain({ config: baseConfig, key: 'sk-secret-123', messages, fetchFn });
		expect(result.length).toBe(20_000);
		expect(result).toBe('x'.repeat(20_000));
	});

	test('bounds long provider error messages', async () => {
		const fetchFn = (async () =>
			jsonResponse(500, { error: { message: 'e'.repeat(1000) } })) as unknown as typeof fetch;
		const message = await thrownMessage(
			fetchExplain({ config: baseConfig, key: 'k', messages, fetchFn })
		);
		expect(message.length).toBeLessThanOrEqual(300);
	});

	test('maps a network failure to the reach-address message', async () => {
		const fetchFn = (async () => {
			throw new TypeError('fetch failed');
		}) as unknown as typeof fetch;
		const message = await thrownMessage(
			fetchExplain({ config: baseConfig, key: 'sk-secret-123', messages, fetchFn })
		);
		expect(message).toBe('Could not reach the AI address. Check the address and your connection.');
		expect(message).not.toContain('sk-secret-123');
	});

	test('rethrows abort errors untouched', async () => {
		const fetchFn = (async () => {
			throw new DOMException('aborted', 'AbortError');
		}) as unknown as typeof fetch;
		let caught: unknown;
		try {
			await fetchExplain({ config: baseConfig, key: 'k', messages, fetchFn });
		} catch (err) {
			caught = err;
		}
		expect(caught).toBeInstanceOf(DOMException);
		expect((caught as DOMException).name).toBe('AbortError');
	});

	test('returns reasoning_content when content is empty', async () => {
		const fetchFn = (async () =>
			jsonResponse(200, {
				choices: [{ message: { content: '', reasoning_content: 'Reasoned answer.' } }]
			})) as unknown as typeof fetch;
		const result = await fetchExplain({ config: baseConfig, key: 'sk-secret-123', messages, fetchFn });
		expect(result).toBe('Reasoned answer.');
	});

	test('empty content throws the unexpected-reply message', async () => {
		const fetchFn = (async () =>
			jsonResponse(200, { choices: [{ message: { content: '' } }] })) as unknown as typeof fetch;
		const message = await thrownMessage(
			fetchExplain({ config: baseConfig, key: 'sk-secret-123', messages, fetchFn })
		);
		expect(message).toBe(
			'The AI provider sent an unexpected reply (no readable text in the response). Check the model name supports chat completions.'
		);
		expect(message).not.toContain('sk-secret-123');
	});

	test('HTML 200 body throws the unexpected-reply message without leaking body or key', async () => {
		const html = '<html><body>HTMLMARKER123 not json</body></html>';
		const fetchFn = (async () =>
			new Response(html, { status: 200, headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch;
		const message = await thrownMessage(
			fetchExplain({ config: baseConfig, key: 'sk-secret-123', messages, fetchFn })
		);
		expect(message).toContain('no readable text in the response');
		expect(message).not.toContain('sk-secret-123');
		expect(message).not.toContain('HTMLMARKER123');
	});

	test('guards missing key and model before fetching', async () => {
		let called = false;
		const fetchFn = (async () => {
			called = true;
			return jsonResponse(200, { choices: [{ message: { content: 'x' } }] });
		}) as unknown as typeof fetch;
		expect(
			await thrownMessage(fetchExplain({ config: baseConfig, key: '', messages, fetchFn }))
		).toContain('key');
		expect(
			await thrownMessage(
				fetchExplain({ config: { ...baseConfig, model: '' }, key: 'k', messages, fetchFn })
			)
		).toContain('model');
		expect(called).toBe(false);
	});

	test('revalidates the base address before fetching', async () => {
		let called = false;
		const fetchFn = (async () => {
			called = true;
			return jsonResponse(200, { choices: [{ message: { content: 'x' } }] });
		}) as unknown as typeof fetch;
		const badConfig = { ...baseConfig, baseUrl: 'http://api.example.com/v1' };
		expect(
			await thrownMessage(fetchExplain({ config: badConfig, key: 'k', messages, fetchFn }))
		).toContain('must use https');
		expect(
			await thrownMessage(testConnection({ config: badConfig, key: 'k', fetchFn }))
		).toContain('must use https');
		expect(called).toBe(false);
	});

	test('testConnection pings with a tiny request', async () => {
		let seenBody: Record<string, unknown> = {};
		const fetchFn = (async (_url: string | URL | Request, init?: RequestInit) => {
			seenBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
			return jsonResponse(200, { choices: [{ message: { content: 'ok' } }] });
		}) as unknown as typeof fetch;
		const result = await testConnection({ config: baseConfig, key: 'sk-secret-123', fetchFn });
		expect(result).toEqual({ ok: true });
		expect(seenBody.model).toBe('test-model');
		expect(seenBody.messages).toEqual([{ role: 'user', content: 'Reply with: ok' }]);
		expect(seenBody).not.toHaveProperty('max_tokens');
		expect(seenBody).not.toHaveProperty('maxOutputTokens');
		expect(seenBody.temperature).toBe(0);
		expect(JSON.stringify(seenBody)).not.toContain('sk-secret-123');
	});

	test('testConnection sends no max_output and succeeds on a reasoning_content-only ping reply', async () => {
		let seenBody: Record<string, unknown> = {};
		const fetchFn = (async (_url: string | URL | Request, init?: RequestInit) => {
			seenBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
			return jsonResponse(200, {
				choices: [{ message: { content: '', reasoning_content: 'ok' } }]
			});
		}) as unknown as typeof fetch;
		const result = await testConnection({ config: baseConfig, key: 'sk-secret-123', fetchFn });
		expect(result).toEqual({ ok: true });
		expect(seenBody).not.toHaveProperty('max_tokens');
		expect(seenBody).not.toHaveProperty('maxOutputTokens');
		expect(seenBody.temperature).toBe(0);
	});
});

test('cleanAiKey trims whitespace and one pair of surrounding quotes on save and load', () => {
	const storage = new StubStorage();
	expect(saveAiKey('  "sk-secret-123"  ', storage)).toBe(true);
	expect(loadAiKey(storage)).toBe('sk-secret-123');
	storage.setItem('stepwise-ai-key', '  sk-other\n');
	expect(loadAiKey(storage)).toBe('sk-other');
});

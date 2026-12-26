export interface AiConfig {
	baseUrl: string;
	model: string;
	instructions: string;
}

export interface AiStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export interface ChatMessage {
	role: 'system' | 'user' | 'assistant';
	content: string;
}

export const AI_CONFIG_KEY = 'stepwise-ai-config-v1';
export const AI_KEY_KEY = 'stepwise-ai-key';
export const DEFAULT_AI_BASE_URL = 'https://api.openai.com/v1';

const CONTEXT_CAP = 8000;
const QUESTION_CAP = 1000;
const INSTRUCTIONS_CAP = 1000;
const PROVIDER_MESSAGE_CAP = 300;

function defaultAiConfig(): AiConfig {
	return { baseUrl: DEFAULT_AI_BASE_URL, model: '', instructions: '' };
}

function storageOrDefault(storage?: AiStorage): AiStorage | null {
	if (storage) return storage;
	try {
		if (typeof localStorage === 'undefined') return null;
		return localStorage;
	} catch {
		return null;
	}
}

export function loadAiConfig(storage?: AiStorage): AiConfig {
	const fallback = defaultAiConfig();
	try {
		const store = storageOrDefault(storage);
		if (!store) return fallback;
		const raw = store.getItem(AI_CONFIG_KEY);
		if (!raw) return fallback;
		const parsed = JSON.parse(raw) as Partial<AiConfig>;
		return {
			baseUrl:
				typeof parsed.baseUrl === 'string' && parsed.baseUrl.length > 0
					? parsed.baseUrl
					: DEFAULT_AI_BASE_URL,
			model: typeof parsed.model === 'string' ? parsed.model : '',
			instructions: typeof parsed.instructions === 'string' ? parsed.instructions : ''
		};
	} catch {
		return fallback;
	}
}

export function saveAiConfig(config: AiConfig, storage?: AiStorage): boolean {
	try {
		const store = storageOrDefault(storage);
		if (!store) return false;
		store.setItem(
			AI_CONFIG_KEY,
			JSON.stringify({
				baseUrl: config.baseUrl,
				model: config.model,
				instructions: config.instructions
			})
		);
		return true;
	} catch {
		// Storage unavailable (private mode, quota). Settings simply do not persist.
		return false;
	}
}

export function cleanAiKey(raw: string): string {
	let k = raw.trim();
	if (k.length >= 2 && ((k[0] === '"' && k[k.length - 1] === '"') || (k[0] === "'" && k[k.length - 1] === "'"))) {
		k = k.slice(1, -1).trim();
	}
	return k;
}

export function loadAiKey(storage?: AiStorage): string {
	try {
		const store = storageOrDefault(storage);
		if (!store) return '';
		return cleanAiKey(store.getItem(AI_KEY_KEY) ?? '');
	} catch {
		return '';
	}
}

export function saveAiKey(key: string, storage?: AiStorage): boolean {
	try {
		const store = storageOrDefault(storage);
		if (!store) return false;
		store.setItem(AI_KEY_KEY, cleanAiKey(key));
		return true;
	} catch {
		// Storage unavailable. The key simply does not persist.
		return false;
	}
}

/**
 * Pick the value a field should show after saved AI settings load: a field
 * the user already dirtied keeps their typing, a field with no saved value
 * (undefined) keeps its current value, otherwise the saved value wins.
 */
export function mergeLoadedAiField(saved: string | undefined, current: string, dirty: boolean): string {
	if (dirty || saved === undefined) return current;
	return saved;
}

export interface AiAnswerRecord {
	q: string;
	a: string;
	at: number;
}

export const AI_ANSWER_Q_CAP = 1000;
export const AI_ANSWER_A_CAP = 20000;

/**
 * Validate a stored AI answer record ({ q, a, at }) before restoring it.
 * Contract: any wrong type, empty answer, non-finite timestamp, or oversize
 * field (q over 1000 chars, a over 20000 chars) is corrupt and yields null.
 * Oversize is rejected, never truncated, so a tampered record cannot
 * silently change what the learner asked or read.
 */
export function validateAiAnswerRecord(raw: unknown): AiAnswerRecord | null {
	if (!isRecord(raw)) return null;
	const { q, a, at } = raw;
	if (typeof q !== 'string' || q.length > AI_ANSWER_Q_CAP) return null;
	if (typeof a !== 'string' || a.length === 0 || a.length > AI_ANSWER_A_CAP) return null;
	if (typeof at !== 'number' || !Number.isFinite(at) || at < 0) return null;
	return { q, a, at };
}

export interface AiThreadMessage {
	role: 'user' | 'assistant';
	content: string;
	at?: number;
	reasoning?: string;
}

export interface AiThreadRecord {
	v: 2;
	messages: AiThreadMessage[];
	updatedAt: number;
}

export const AI_THREAD_MAX_MESSAGES = 40;
export const AI_THREAD_TOTAL_CAP = 12000;
export const AI_THREAD_LAST_ANSWER_CAP = 6000;
export const AI_THREAD_OLDER_ANSWER_CAP = 800;
export const AI_THREAD_HISTORY_MAX_MESSAGES = 8;
export const AI_REASONING_CAP = 8000;

const HISTORY_TRUNCATION_MARKER = '\n[... earlier part omitted ...]';

/**
 * Validate a stored AI conversation thread ({ v: 2, messages, updatedAt }).
 * Strict, like validateAiAnswerRecord: any wrong type, oversize field,
 * bad role, bad timestamp, or empty assistant/reasoning content is corrupt
 * and yields null; oversize is rejected, never truncated.
 * User content may be empty: asking with no custom question stores an empty
 * user message (the legacy record's q was allowed to be empty too), and that
 * must round-trip. Assistant content must be non-empty. If reasoning is
 * present it must be a non-empty string within AI_REASONING_CAP.
 */
export function validateAiThreadRecord(raw: unknown): AiThreadRecord | null {
	if (!isRecord(raw)) return null;
	if (raw.v !== 2) return null;
	if (typeof raw.updatedAt !== 'number' || !Number.isFinite(raw.updatedAt) || raw.updatedAt < 0) return null;
	if (!Array.isArray(raw.messages) || raw.messages.length === 0 || raw.messages.length > AI_THREAD_MAX_MESSAGES) {
		return null;
	}
	const messages: AiThreadMessage[] = [];
	for (const item of raw.messages) {
		if (!isRecord(item)) return null;
		const role = item.role;
		if (role !== 'user' && role !== 'assistant') return null;
		const cap = role === 'user' ? AI_ANSWER_Q_CAP : AI_ANSWER_A_CAP;
		if (typeof item.content !== 'string' || item.content.length > cap) return null;
		if (role === 'assistant' && item.content.length === 0) return null;
		const message: AiThreadMessage = { role, content: item.content };
		if (item.at !== undefined) {
			if (typeof item.at !== 'number' || !Number.isFinite(item.at) || item.at < 0) return null;
			message.at = item.at;
		}
		if (item.reasoning !== undefined) {
			if (typeof item.reasoning !== 'string' || item.reasoning.length === 0 || item.reasoning.length > AI_REASONING_CAP) {
				return null;
			}
			message.reasoning = item.reasoning;
		}
		messages.push(message);
	}
	return { v: 2, messages, updatedAt: raw.updatedAt };
}

/** Map a legacy single-pair record onto a two-message thread. No write-back. */
export function legacyRecordToThread(record: AiAnswerRecord): AiThreadMessage[] {
	return [
		{ role: 'user', content: record.q, at: record.at },
		{ role: 'assistant', content: record.a, at: record.at }
	];
}

function cappedHistoryContent(content: string, cap: number): string {
	if (content.length <= cap) return content;
	return content.slice(0, cap) + HISTORY_TRUNCATION_MARKER;
}

/**
 * Provider history for a follow-up ask, within a fixed character budget.
 * Takes the last AI_THREAD_HISTORY_MAX_MESSAGES messages in chronological
 * order; caps each message (user AI_ANSWER_Q_CAP, newest assistant when it
 * is the last message AI_THREAD_LAST_ANSWER_CAP, older assistants
 * AI_THREAD_OLDER_ANSWER_CAP) by head-slicing and appending the
 * truncation marker only when truncated; then drops oldest messages from
 * the front (whole user+assistant pairs where possible) until the total is
 * within AI_THREAD_TOTAL_CAP. Reasoning is never included.
 */
export function historyForProvider(messages: readonly AiThreadMessage[]): ChatMessage[] {
	const window = messages.slice(-AI_THREAD_HISTORY_MAX_MESSAGES);
	const out: ChatMessage[] = window.map((message, index) => {
		const isLast = index === window.length - 1;
		const cap =
			message.role === 'user'
				? AI_ANSWER_Q_CAP
				: isLast
					? AI_THREAD_LAST_ANSWER_CAP
					: AI_THREAD_OLDER_ANSWER_CAP;
		return { role: message.role, content: cappedHistoryContent(message.content, cap) };
	});
	const total = (): number => out.reduce((sum, message) => sum + message.content.length, 0);
	while (out.length > 0 && total() > AI_THREAD_TOTAL_CAP) {
		if (out.length >= 2 && out[0].role === 'user' && out[1].role === 'assistant') {
			out.splice(0, 2);
		} else {
			out.splice(0, 1);
		}
	}
	return out;
}

export function clearAiConfig(storage?: AiStorage): boolean {
	const store = storageOrDefault(storage);
	if (!store) return false;
	let removed = true;
	try {
		store.removeItem(AI_CONFIG_KEY);
	} catch {
		removed = false;
		// Keep going so the key removal below still runs.
	}
	try {
		store.removeItem(AI_KEY_KEY);
	} catch {
		removed = false;
		// Storage unavailable.
	}
	return removed;
}

export function validateBaseUrl(raw: string): string {
	const trimmed = raw.trim();
	let url: URL;
	try {
		url = new URL(trimmed);
	} catch {
		throw new Error('Enter a full address like https://api.openai.com/v1');
	}
	if (url.username || url.password) {
		throw new Error('The address must not include a username or password.');
	}
	if (url.hash) {
		throw new Error('The address must not include a fragment.');
	}
	const isLocalhost =
		url.hostname === 'localhost' ||
		url.hostname === '127.0.0.1' ||
		url.hostname === '[::1]' ||
		url.hostname === '::1';
	if (url.protocol === 'https:') {
		// Any host is allowed over https.
	} else if (url.protocol === 'http:' && isLocalhost) {
		// Plain http is allowed only on this computer.
	} else {
		throw new Error(
			'For safety, the address must use https (http is allowed only on this computer\'s localhost).'
		);
	}
	const path = url.pathname.replace(/\/+$/, '');
	return url.origin + path;
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
	return typeof value === 'object' && value !== null;
}

function nonEmptyString(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function stringList(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function objectList(value: unknown): UnknownRecord[] {
	if (!Array.isArray(value)) return [];
	return value.filter(isRecord);
}

/**
 * Learner-visible context for one step. Reads an explicit allowlist of fields
 * per step type and nothing else, so hidden lesson data never reaches a prompt.
 */
export function extractStepContext(step: unknown): string {
	if (!isRecord(step)) return 'Type: unknown';
	const sections: string[] = [];
	const type = nonEmptyString(step.type) ?? 'unknown';
	sections.push('Type: ' + type);
	const lang = nonEmptyString(step.lang);
	if (lang) sections.push('Language: ' + lang);
	const say = nonEmptyString(step.say);
	if (say) sections.push('Intro: ' + say);

	const labelled = (label: string, value: string | undefined): void => {
		if (value !== undefined) sections.push(label + ': ' + value);
	};
	const block = (label: string, value: string | undefined): void => {
		if (value !== undefined) sections.push(label + ':\n' + value);
	};
	const list = (label: string, values: string[]): void => {
		if (values.length > 0) sections.push(label + ':\n' + values.map((value) => '- ' + value).join('\n'));
	};

	switch (type) {
		case 'showCode': {
			block('Code', nonEmptyString(step.code));
			for (const focus of objectList(step.focus)) {
				const note = nonEmptyString(focus.note);
				const goal = nonEmptyString(focus.goal);
				if (note) labelled('Focus', goal ? note + ' Goal: ' + goal : note);
			}
			break;
		}
		case 'predict': {
			block('Code', nonEmptyString(step.code));
			labelled('Question', nonEmptyString(step.question));
			list('Choices', stringList(step.choices));
			break;
		}
		case 'quiz': {
			labelled('Question', nonEmptyString(step.question));
			list('Choices', stringList(step.choices));
			break;
		}
		case 'run': {
			block('Code', nonEmptyString(step.code));
			labelled('Note', nonEmptyString(step.note));
			break;
		}
		case 'fill': {
			block('Code', nonEmptyString(step.code));
			break;
		}
		case 'edit': {
			labelled('Task', nonEmptyString(step.task));
			block('Starter', nonEmptyString(step.starter));
			if (isRecord(step.starterFiles)) {
				for (const [path, text] of Object.entries(step.starterFiles)) {
					if (typeof text === 'string' && text.trim().length > 0) {
						sections.push('Starter file ' + path + ':\n' + text);
					}
				}
			}
			break;
		}
		case 'diagram':
		case 'diagramSpotbug': {
			labelled('Caption', nonEmptyString(step.caption));
			list('Stage notes', stringList(step.stageNotes));
			if (isRecord(step.visual)) {
				const nodes = objectList(step.visual.nodes)
					.map((node) => {
						const label = nonEmptyString(node.label);
						if (!label) return undefined;
						const sub = nonEmptyString(node.sub);
						return sub ? label + ' (' + sub + ')' : label;
					})
					.filter((value): value is string => value !== undefined);
				list('Nodes', nodes);
				const edges = objectList(step.visual.edges)
					.map((edge) => {
						const from = nonEmptyString(edge.from);
						const to = nonEmptyString(edge.to);
						if (!from || !to) return undefined;
						const label = nonEmptyString(edge.label);
						return from + ' -> ' + to + (label ? ': ' + label : '');
					})
					.filter((value): value is string => value !== undefined);
				list('Edges', edges);
			}
			break;
		}
		case 'labelDiagram':
		case 'stageOrder': {
			// Node labels/order are the learner's task; caption only, no answers.
			labelled('Caption', nonEmptyString(step.caption));
			break;
		}
		case 'parsons': {
			labelled('Task', nonEmptyString(step.task));
			const lines = objectList(step.lines)
				.map((line) => nonEmptyString(line.code))
				.filter((value): value is string => value !== undefined);
			list('Lines', lines);
			break;
		}
		case 'order': {
			labelled('Question', nonEmptyString(step.question));
			const items = objectList(step.items)
				.map((item) => nonEmptyString(item.text))
				.filter((value): value is string => value !== undefined);
			list('Items', items);
			break;
		}
		case 'match': {
			labelled('Question', nonEmptyString(step.question));
			const lefts = objectList(step.pairs)
				.map((pair) => nonEmptyString(pair.left))
				.filter((value): value is string => value !== undefined);
			list('Left items', lefts);
			list('Options', stringList(step.options));
			break;
		}
		case 'trace': {
			block('Code', nonEmptyString(step.code));
			labelled('Question', nonEmptyString(step.question));
			list('Choices', stringList(step.choices));
			break;
		}
		case 'spotbug': {
			block('Code', nonEmptyString(step.code));
			labelled('Question', nonEmptyString(step.question));
			labelled('Hint', nonEmptyString(step.hint));
			break;
		}
		case 'recall': {
			labelled('Template', nonEmptyString(step.template));
			break;
		}
		case 'recap': {
			list('Bullets', stringList(step.bullets));
			break;
		}
		default:
			break;
	}
	return sections.join('\n\n');
}

export interface BuildExplainMessagesArgs {
	trackTitle: string;
	lessonTitle: string;
	stepType: string;
	contextText: string;
	question?: string;
	instructions?: string;
	history?: readonly AiThreadMessage[];
}

export function buildExplainMessages(args: BuildExplainMessagesArgs): ChatMessage[] {
	let system =
		'You are a patient beginner tutor. Explain like you are talking to a first-time programmer. ' +
		'Use short paragraphs and plain words. Define any jargon you must use. Refer to the learner\'s code and the step context given. ' +
		'Do not simply complete the current exercise or hand over the answer; give an explanation or a hint that helps them work it out. ' +
		'When you mention a method or function the learner may not know yet (for example `list.append(x)`, `vec.push(x)`, `fmt.Println(x)`), say briefly in plain words what it does and how it is used, the first time you mention it. ' +
		'When you show code, put it in a fenced code block tagged with the code\'s language (for example, ```ts for TypeScript, ```rust for Rust, and so on), whatever language the snippet is in.';
	const instructions = (args.instructions ?? '').trim();
	if (instructions.length > 0) {
		system += '\n\nLearner instructions: ' + instructions.slice(0, INSTRUCTIONS_CAP);
	}
	const context = args.contextText ?? '';
	const cappedContext =
		context.length > CONTEXT_CAP ? context.slice(0, CONTEXT_CAP) + '\n[truncated]' : context;
	const questionText = (args.question ?? '').trim();
	const question = (questionText.length > 0 ? questionText : 'Explain this step in plain words for a beginner.').slice(
		0,
		QUESTION_CAP
	);
	const user =
		'Track: ' + args.trackTitle + '\n' +
		'Lesson: ' + args.lessonTitle + '\n' +
		'Step type: ' + args.stepType + '\n\n' +
		'Context:\n' + cappedContext + '\n\n' +
		'Question:\n' + question;
	const historyMessages = args.history ? historyForProvider(args.history) : [];
	return [
		{ role: 'system', content: system },
		...historyMessages,
		{ role: 'user', content: user }
	];
}

type FetchFn = typeof fetch;

export interface FetchExplainArgs {
	config: AiConfig;
	key: string;
	messages: ChatMessage[];
	signal?: AbortSignal;
	fetchFn?: FetchFn;
}

interface RequestChatArgs extends FetchExplainArgs {
	temperature: number;
}

function mappedStatusError(status: number): string {
	if (status === 401) return 'The AI address rejected the key. Check the key and try again.';
	if (status === 404) return 'Model or address not found. Check the model name and address.';
	if (status === 429) return 'The AI provider rate limited the request. Wait and try again.';
	return 'AI request failed (HTTP ' + status + ').';
}

function scrubProviderMessage(message: string, key: string): string {
	const trimmedKey = key.trim();
	const scrubbed = trimmedKey.length > 0 ? message.split(trimmedKey).join('[redacted]') : message;
	return scrubbed.trim().slice(0, PROVIDER_MESSAGE_CAP);
}

function statusFromError(err: unknown): number | undefined {
	if (!isRecord(err)) return undefined;
	if (typeof err.statusCode === 'number') return err.statusCode;
	if (typeof err.status === 'number') return err.status;
	if (isRecord(err.response) && typeof err.response.statusCode === 'number') {
		return err.response.statusCode;
	}
	return undefined;
}

const UNEXPECTED_REPLY_MESSAGE =
	'The AI provider sent an unexpected reply (no readable text in the response). Check the model name supports chat completions.';

export interface AiExplainTurn {
	text: string;
	reasoningText?: string;
}

async function requestChatTurn(args: RequestChatArgs): Promise<AiExplainTurn> {
	const key = (args.key ?? '').trim();
	if (key.length === 0) throw new Error('Add your AI key on the dashboard first.');
	const model = (args.config.model ?? '').trim();
	if (model.length === 0) throw new Error('Add a model name on the dashboard first.');
	// Revalidate at call time, not only when saving, so a tampered stored
	// address can never be fetched. Both fetchExplain and testConnection
	// reach the network only through here, and validateBaseUrl throws its
	// plain error before any SDK import or fetch.
	const baseUrl = validateBaseUrl(args.config.baseUrl ?? '');
	let resultText = '';
	let resultReasoning: string | undefined;
	try {
		// Dynamic imports keep the SDK out of the initial dashboard and
		// player chunks until the learner first asks for AI help or tests
		// the connection.
		const [{ generateText }, { createOpenAICompatible }] = await Promise.all([
			import('ai'),
			import('@ai-sdk/openai-compatible')
		]);
		const provider = createOpenAICompatible({
			name: 'custom',
			baseURL: baseUrl,
			apiKey: key,
			...(args.fetchFn ? { fetch: args.fetchFn } : {})
		});
		const result = await generateText({
			model: provider(model),
			messages: args.messages,
			temperature: args.temperature,
			// One attempt only. The SDK otherwise retries retryable failures
			// with backoff and wraps the last error in a RetryError, which
			// would lose the status code mapped below.
			maxRetries: 0,
			// buildExplainMessages puts the system prompt in messages, which
			// the SDK otherwise rejects in the messages field.
			allowSystemInMessages: true,
			...(args.signal ? { abortSignal: args.signal } : {})
		});
		resultText = result.text;
		resultReasoning = result.reasoningText;
	} catch (err) {
		if (typeof err === 'object' && err !== null && 'name' in err && err.name === 'AbortError') {
			throw err;
		}
		const status = statusFromError(err);
		if (status !== undefined && status >= 200 && status < 300) {
			// The provider answered success but the body was not readable
			// chat JSON (for example an HTML error page from a gateway).
			throw new Error(UNEXPECTED_REPLY_MESSAGE);
		}
		if (status !== undefined) {
			// APICallError.message carries the provider error message (and is
			// empty when the body was not provider-shaped JSON). The response
			// body and request values are never read here, as they may contain
			// the key, so scrubbing the message is mandatory.
			const providerMessage = err instanceof Error ? err.message : '';
			const baseMessage =
				providerMessage.trim().length > 0
					? scrubProviderMessage(providerMessage, key)
					: mappedStatusError(status);
			throw new Error(
				status === 401
					? baseMessage +
						' Check the key belongs to this address and was pasted without extra characters.'
					: baseMessage
			);
		}
		if (err instanceof TypeError) {
			throw new Error('Could not reach the AI address. Check the address and your connection.');
		}
		throw new Error(UNEXPECTED_REPLY_MESSAGE);
	}
	// Cap at the storage limit (AI_ANSWER_A_CAP) here, at the fetch boundary,
	// so the live answer, the stored answer and a restored answer are the same
	// text. Reasoning is capped separately at AI_REASONING_CAP. Truncation is silent.
	if (resultText.length === 0 && !(resultReasoning && resultReasoning.length > 0)) {
		throw new Error(UNEXPECTED_REPLY_MESSAGE);
	}
	return {
		text: resultText.slice(0, AI_ANSWER_A_CAP),
		reasoningText:
			resultReasoning && resultReasoning.length > 0
				? resultReasoning.slice(0, AI_REASONING_CAP)
				: undefined
	};
}

async function requestChat(args: RequestChatArgs): Promise<string> {
	const turn = await requestChatTurn(args);
	return (turn.text || turn.reasoningText || '').slice(0, AI_ANSWER_A_CAP);
}

export function fetchExplain(args: FetchExplainArgs): Promise<string> {
	return requestChat({ ...args, temperature: 0.3 });
}

export function fetchExplainTurn(args: FetchExplainArgs): Promise<AiExplainTurn> {
	return requestChatTurn({ ...args, temperature: 0.3 });
}

export async function testConnection(args: {
	config: AiConfig;
	key: string;
	signal?: AbortSignal;
	fetchFn?: FetchFn;
}): Promise<{ ok: true }> {
	await requestChat({
		config: args.config,
		key: args.key,
		signal: args.signal,
		fetchFn: args.fetchFn,
		messages: [{ role: 'user', content: 'Reply with: ok' }],
		temperature: 0
	});
	return { ok: true };
}
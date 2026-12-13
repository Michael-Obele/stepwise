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
const PROVIDER_BODY_CAP = 262144;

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

export function loadAiKey(storage?: AiStorage): string {
	try {
		const store = storageOrDefault(storage);
		if (!store) return '';
		return store.getItem(AI_KEY_KEY) ?? '';
	} catch {
		return '';
	}
}

export function saveAiKey(key: string, storage?: AiStorage): boolean {
	try {
		const store = storageOrDefault(storage);
		if (!store) return false;
		store.setItem(AI_KEY_KEY, key);
		return true;
	} catch {
		// Storage unavailable. The key simply does not persist.
		return false;
	}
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
		case 'diagram': {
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
}

export function buildExplainMessages(args: BuildExplainMessagesArgs): ChatMessage[] {
	let system =
		'You are a patient beginner tutor. Explain like you are talking to a first-time programmer. ' +
		'Use short paragraphs and plain words. Define any jargon you must use. Refer to the learner\'s code and the step context given. ' +
		'Do not simply complete the current exercise or hand over the answer; give an explanation or a hint that helps them work it out.';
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
	return [
		{ role: 'system', content: system },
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
	maxTokens?: number;
}

function mappedStatusError(status: number): string {
	if (status === 401) return 'The AI address rejected the key. Check the key and try again.';
	if (status === 404) return 'Model or address not found. Check the model name and address.';
	if (status === 429) return 'The AI provider rate limited the request. Wait and try again.';
	return 'AI request failed (HTTP ' + status + ').';
}

function providerMessageFromBody(body: unknown, key: string): string | undefined {
	if (!isRecord(body)) return undefined;
	let message: string | undefined;
	const errorValue = body.error;
	if (typeof errorValue === 'string' && errorValue.trim().length > 0) {
		message = errorValue;
	} else if (isRecord(errorValue)) {
		message = nonEmptyString(errorValue.message);
	}
	if (!message) message = nonEmptyString(body.message);
	if (!message) return undefined;
	const trimmedKey = key.trim();
	if (trimmedKey.length > 0) message = message.split(trimmedKey).join('[redacted]');
	return message.trim().slice(0, PROVIDER_MESSAGE_CAP);
}

function contentFromBody(body: unknown): string | undefined {
	if (!isRecord(body)) return undefined;
	const choices = body.choices;
	if (!Array.isArray(choices) || choices.length === 0) return undefined;
	const first = choices[0];
	if (!isRecord(first)) return undefined;
	const message = first.message;
	if (!isRecord(message)) return undefined;
	const content = message.content;
	if (typeof content === 'string') return content.length > 0 ? content : undefined;
	if (Array.isArray(content)) {
		const parts = content
			.filter(isRecord)
			.map((part) => nonEmptyString(part.text))
			.filter((value): value is string => value !== undefined);
		return parts.length > 0 ? parts.join('') : undefined;
	}
	return undefined;
}

async function requestChat(args: RequestChatArgs): Promise<string> {
	const key = (args.key ?? '').trim();
	if (key.length === 0) throw new Error('Add your AI key on the dashboard first.');
	const model = (args.config.model ?? '').trim();
	if (model.length === 0) throw new Error('Add a model name on the dashboard first.');
	// Revalidate at call time, not only when saving, so a tampered stored
	// address can never be fetched. Both fetchExplain and testConnection
	// reach the network only through here, and validateBaseUrl throws its
	// plain error before any fetch.
	const baseUrl = validateBaseUrl(args.config.baseUrl ?? '');
	const doFetch = args.fetchFn ?? fetch;
	let response: Response;
	try {
		response = await doFetch(baseUrl + '/chat/completions', {
			method: 'POST',
			headers: {
				Authorization: 'Bearer ' + key,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				model,
				messages: args.messages,
				temperature: args.temperature,
				...(args.maxTokens !== undefined ? { max_tokens: args.maxTokens } : {})
			}),
			...(args.signal ? { signal: args.signal } : {})
		});
	} catch (err) {
		if (err instanceof Error && err.name === 'AbortError') throw err;
		throw new Error('Could not reach the AI address. Check the address and your connection.');
	}

	let body: unknown = null;
	let raw = '';
	if (typeof response.text === 'function') {
		try {
			// Cap the provider body before parsing so an oversized reply cannot
			// force an unbounded parse; a truncated body fails to parse below
			// and falls through to the status mapping, as unparseable bodies do.
			raw = (await response.text()).slice(0, PROVIDER_BODY_CAP);
		} catch {
			raw = '';
		}
	}
	if (raw.length > 0) {
		try {
			body = JSON.parse(raw) as unknown;
		} catch {
			body = null;
		}
	} else if (typeof response.json === 'function') {
		try {
			body = await response.json();
		} catch {
			body = null;
		}
	}

	if (!response.ok) {
		const providerMessage = providerMessageFromBody(body, key);
		if (providerMessage) throw new Error(providerMessage);
		throw new Error(mappedStatusError(response.status));
	}
	const content = contentFromBody(body);
	if (content === undefined) {
		throw new Error('The AI provider sent an unexpected reply.');
	}
	return content;
}

export function fetchExplain(args: FetchExplainArgs): Promise<string> {
	return requestChat({ ...args, temperature: 0.3 });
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
		temperature: 0,
		maxTokens: 5
	});
	return { ok: true };
}
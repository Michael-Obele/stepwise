// Pure builder for a copy-paste fix prompt handed to an external AI when a
// lesson step fails (for example a rustc E0308 on an edit step). The builder
// receives only the fields below: it has no access to companion tokens,
// secrets, or any browser storage, so it cannot leak them by design.

export const FIX_PROMPT_CODE_CAP = 4000;
export const FIX_PROMPT_ERROR_CAP = 4000;

export interface FixPromptInput {
	title: string;
	trackId: string;
	stepType: string;
	code: string;
	errorText: string;
	lessonUrl?: string;
}

const TRUNCATED_MARKER = '[truncated]';

function capText(text: string, cap: number): string {
	if (text.length <= cap) return text;
	return text.slice(0, cap) + '\n' + TRUNCATED_MARKER;
}

export function buildFixPrompt(input: FixPromptInput): string {
	const code = capText(input.code ?? '', FIX_PROMPT_CODE_CAP);
	const errorText = capText(input.errorText ?? '', FIX_PROMPT_ERROR_CAP);
	const lessonLines = [
		'Title: ' + input.title,
		'Track: ' + input.trackId,
		'Step type: ' + input.stepType
	];
	if (input.lessonUrl) lessonLines.push('Lesson: ' + input.lessonUrl);
	return [
		'Fix this Stepwise lesson so the code below passes.',
		'',
		'LESSON',
		...lessonLines,
		'',
		'CODE',
		'```',
		code,
		'```',
		'',
		'ERROR OUTPUT',
		'```',
		errorText,
		'```',
		'',
		'INSTRUCTIONS',
		'- Return ONLY the one corrected lesson JSON object (no envelope), keeping its existing id unchanged so Stepwise updates that lesson file in place.',
		'- Repair the failing step only; keep every other step unchanged.',
		'- The starter must fail tests and the solution must pass. (For non-edit steps, the code must pass as claimed.)',
		'- Expected outputs must be exact.',
		'- Explanations must link official docs (https).',
		'- Do not change other lessons.',
		'- No explanations outside the JSON.'
	].join('\n');
}
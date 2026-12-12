import * as v from 'valibot';

const id = v.pipe(v.string(), v.minLength(1), v.maxLength(80));
const str = v.pipe(v.string(), v.minLength(1));
const say = v.pipe(v.string(), v.minLength(1), v.maxLength(400));

export const normalizeSchema = v.object({
	trim: v.optional(v.boolean()),
	sortLines: v.optional(v.boolean()),
	numericTolerance: v.optional(v.nullable(v.number())),
});

const focusSchema = v.object({
	lines: v.tuple([v.number(), v.number()]),
	note: str,
});

const choicesSchema = v.pipe(v.array(v.string()), v.minLength(2), v.maxLength(4));
// D12 acceptance: optional on run/predict/fill only (not showCode/quiz/edit); at least 1 entry when present.
const acceptOutputs = v.optional(v.pipe(v.array(v.string()), v.minLength(1)));

export const stepSchema = v.variant('type', [
	v.object({ type: v.literal('say'), say }),
	v.object({
		type: v.literal('showCode'),
		say,
		lang: str,
		code: str,
		expectedOutput: v.optional(v.string()),
		focus: v.array(focusSchema),
		normalize: v.optional(normalizeSchema),
	}),
	v.object({
		type: v.literal('predict'),
		say,
		lang: str,
		code: str,
		question: str,
		choices: choicesSchema,
		answerIndex: v.number(),
		whyChosen: str,
		whyOthers: v.array(v.string()),
		acceptOutputs,
		normalize: v.optional(normalizeSchema),
	}),
	v.object({
		type: v.literal('quiz'),
		say,
		question: str,
		choices: choicesSchema,
		answerIndex: v.number(),
		whyChosen: str,
		whyOthers: v.array(v.string()),
	}),
	v.object({
		type: v.literal('run'),
		say,
		lang: str,
		code: str,
		expectedOutput: v.string(),
		note: v.string(),
		acceptOutputs,
		normalize: v.optional(normalizeSchema),
	}),
	v.object({
		type: v.literal('fill'),
		say,
		code: str,
		expectedOutput: v.string(),
		blanks: v.pipe(
			v.array(
				v.object({
					id,
					choices: choicesSchema,
					answerIndex: v.number(),
					why: str,
				}),
			),
			v.minLength(1),
			v.maxLength(4),
		),
		acceptOutputs,
		normalize: v.optional(normalizeSchema),
	}),
	v.object({
		type: v.literal('edit'),
		say,
		lang: str,
		starter: str,
		task: str,
		solution: str,
		tests: v.pipe(
			v.array(
				v.object({
					name: str,
					files: v.record(
						v.pipe(
							v.string(),
							v.check(
								(key) =>
									!key.startsWith('/') &&
									!/^[a-zA-Z]:[\\/]/.test(key) &&
									!key.split(/[\\/]/).includes('..'),
								'test file path must be relative and must not contain \'..\' segments',
							),
						),
						v.string(),
					),
				}),
			),
			v.minLength(1),
		),
	}),
	v.object({
		type: v.literal('diagram'),
		say,
		caption: str,
		visual: v.object({
			kind: v.picklist(['boxes', 'flow', 'stack', 'timeline']),
			nodes: v.pipe(
				v.array(
					v.object({
						id,
						label: v.pipe(v.string(), v.minLength(1), v.maxLength(60)),
						sub: v.optional(v.pipe(v.string(), v.maxLength(80))),
					}),
				),
				v.minLength(1),
			),
			edges: v.array(
				v.object({
					from: id,
					to: id,
					label: v.optional(v.pipe(v.string(), v.maxLength(40))),
				}),
			),
			start: v.array(id),
			highlights: v.array(v.array(id)),
		}),
	}),
	v.object({
		type: v.literal('recap'),
		say,
		bullets: v.pipe(v.array(v.string()), v.minLength(3), v.maxLength(5)),
		nextConcept: v.nullable(id),
	}),
]);

export const trackSchema = v.object({
	schema: v.literal(1),
	id,
	title: str,
	languageVersion: str,
	profile: v.pipe(
		v.string(),
		v.minLength(3, 'profile must look like dart-run or python-run'),
		v.regex(/^[a-z0-9][a-z0-9-]*$/, 'profile must use lowercase letters, digits, and hyphens, like dart-run or python-run'),
	),
	modules: v.array(id),
});

export const moduleSchema = v.object({
	schema: v.literal(1),
	id,
	title: str,
	outcome: str,
	concepts: v.array(
		v.object({
			id,
			title: str,
			prerequisites: v.array(id),
		}),
	),
	lessons: v.array(id),
});

export const lessonSchema = v.object({
	schema: v.literal(1),
	id,
	title: str,
	concept: id,
	prerequisites: v.array(id),
	minutes: v.pipe(v.number(), v.minValue(3), v.maxValue(15)),
	steps: v.pipe(v.array(stepSchema), v.minLength(6), v.maxLength(14)),
	sources: v.pipe(v.array(str), v.minLength(1)),
});

export { v };
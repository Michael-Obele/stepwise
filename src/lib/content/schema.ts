import * as v from 'valibot';

const id = v.pipe(v.string(), v.minLength(1), v.maxLength(80));
const str = v.pipe(v.string(), v.minLength(1));
const say = v.pipe(v.string(), v.minLength(1), v.maxLength(4000));
const kebabId = v.pipe(
	v.string(),
	v.regex(/^[a-z0-9][a-z0-9-]*$/, 'id must be kebab-case'),
	v.minLength(1),
	v.maxLength(80),
);
const lineCode = v.pipe(
	v.string(),
	v.minLength(1),
	v.check((s) => !s.includes('\n'), 'line code must not contain a newline'),
);

export const normalizeSchema = v.object({
	trim: v.optional(v.boolean()),
	sortLines: v.optional(v.boolean()),
	numericTolerance: v.optional(v.nullable(v.number())),
});

const focusSchema = v.object({
	lines: v.tuple([v.number(), v.number()]),
	note: str,
	goal: v.optional(v.pipe(v.string(), v.maxLength(320))),
});

// Diagram kinds every diagram-bearing step accepts. Exported so the content
// checker can report kinds no lesson uses yet; the picklists below use it too.
export const DIAGRAM_KINDS = ['boxes', 'flow', 'stack', 'timeline', 'tree', 'grid', 'callstack', 'sequence', 'states', 'memory'] as const;

const choicesSchema = v.pipe(v.array(v.string()), v.minLength(2));
// D12 acceptance: optional on run/predict/fill only (not showCode/quiz/edit); at least 1 entry when present.
const acceptOutputs = v.optional(v.pipe(v.array(v.string()), v.minLength(1)));

// Project-scale lessons (additive, schema stays 1): multi-file edit payloads and
// run-step argv/stdin. File paths pass the same traversal rules as test files.
const safeFilePath = v.pipe(
	v.string(),
	v.check(
		(key) =>
			!key.startsWith('/') &&
			!/^[a-zA-Z]:[\\/]/.test(key) &&
			!key.split(/[\\/]/).includes('..'),
		'file path must be relative and must not contain \'..\' segments',
	),
);
const projectFiles = v.optional(
	v.pipe(
		v.record(safeFilePath, v.pipe(v.string(), v.maxLength(20 * 1024))),
		v.check(
			(rec) => Object.keys(rec).length >= 1 && Object.keys(rec).length <= 8,
			'project files must hold between 1 and 8 files, each at most 20 KB',
		),
	),
);
// XOR rule for edit steps: exactly one representation, legacy starter/solution
// OR starterFiles/solutionFiles, never both and never a half of either pair.
// Demo main (additive, schema stays 1): a runnable entrypoint snippet for
// edit steps whose code has no entrypoint of its own (library-style lessons).
// The snippet reads test values from stdin, one line per inputs entry in
// declared order, calls the lesson code, and prints the result. Rust: contents
// of src/main.rs using the lib crate (use stepwise_tmp::...). Go: contents of
// an extra package-main file with func main. Python/dart: code appended to the
// single file (python under a main guard, dart as void main).
const demoSchema = v.object({
	main: v.pipe(v.string(), v.minLength(1), v.maxLength(16000)),
	inputs: v.optional(
		v.pipe(
			v.array(
				v.object({
					id: kebabId,
					label: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
					default: v.optional(v.pipe(v.string(), v.maxLength(500))),
				}),
			),
			v.maxLength(6),
		),
	),
});
function editRepresentationOk(s: {
	type: 'edit';
	say: string;
	lang: string;
	starter?: string;
	task: string;
	solution?: string;
	starterFiles?: Record<string, string>;
	solutionFiles?: Record<string, string>;
	demo?: { main: string; inputs?: Array<{ id: string; label: string; default?: string }> };
	tests: { name: string; files: Record<string, string> }[];
}): boolean {
	const legacy = s.starter !== undefined && s.solution !== undefined && s.starterFiles === undefined && s.solutionFiles === undefined;
	const files = s.starterFiles !== undefined && s.solutionFiles !== undefined && s.starter === undefined && s.solution === undefined;
	return legacy !== files;
}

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
		argv: v.optional(v.pipe(v.array(v.pipe(v.string(), v.maxLength(4096))), v.maxLength(8))),
		stdin: v.optional(v.pipe(v.string(), v.maxLength(10 * 1024))),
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
		),
		acceptOutputs,
		normalize: v.optional(normalizeSchema),
	}),
	v.pipe(v.object({
		type: v.literal('edit'),
		say,
		lang: str,
		starter: v.optional(str),
		task: str,
		solution: v.optional(str),
		starterFiles: projectFiles,
		solutionFiles: projectFiles,
		demo: v.optional(demoSchema),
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
	}), v.check(editRepresentationOk, 'XOR rule: edit step must carry exactly one representation, legacy starter/solution XOR starterFiles/solutionFiles (never both, never half of a pair)')),
	v.object({
		type: v.literal('diagram'),
		say,
		caption: str,
		visual: v.object({
			kind: v.picklist(DIAGRAM_KINDS),
			cols: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
			nodes: v.pipe(
				v.array(
					v.object({
						id,
						label: v.pipe(v.string(), v.minLength(1), v.maxLength(240)),
						sub: v.optional(v.pipe(v.string(), v.maxLength(320))),
						region: v.optional(v.picklist(['stack', 'heap'])),
					}),
				),
				v.minLength(1),
			),
			edges: v.array(
				v.object({
					from: id,
					to: id,
					label: v.optional(v.pipe(v.string(), v.maxLength(160))),
					dashed: v.optional(v.boolean()),
				}),
			),
			start: v.array(id),
			highlights: v.array(v.array(id)),
		}),
		stageNotes: v.optional(v.array(v.pipe(v.string(), v.maxLength(480)))),
		animate: v.optional(v.boolean()),
	}),
	v.object({
		type: v.literal('labelDiagram'),
		say,
		question: str,
		caption: str,
		visual: v.object({
			kind: v.picklist(DIAGRAM_KINDS),
			cols: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
			nodes: v.pipe(
				v.array(
					v.object({
						id,
						label: v.pipe(v.string(), v.minLength(1), v.maxLength(240)),
						sub: v.optional(v.pipe(v.string(), v.maxLength(320))),
						region: v.optional(v.picklist(['stack', 'heap'])),
					}),
				),
				v.minLength(1),
			),
			edges: v.array(
				v.object({
					from: id,
					to: id,
					label: v.optional(v.pipe(v.string(), v.maxLength(160))),
					dashed: v.optional(v.boolean()),
				}),
			),
			start: v.array(id),
			highlights: v.array(v.array(id)),
		}),
		distractors: v.optional(v.array(v.pipe(v.string(), v.minLength(1), v.maxLength(240)))),
		why: str,
	}),
	v.object({
		type: v.literal('diagramSpotbug'),
		say,
		question: str,
		caption: str,
		visual: v.object({
			kind: v.picklist(DIAGRAM_KINDS),
			cols: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
			nodes: v.pipe(
				v.array(
					v.object({
						id,
						label: v.pipe(v.string(), v.minLength(1), v.maxLength(240)),
						sub: v.optional(v.pipe(v.string(), v.maxLength(320))),
						region: v.optional(v.picklist(['stack', 'heap'])),
					}),
				),
				v.minLength(1),
			),
			edges: v.array(
				v.object({
					from: id,
					to: id,
					label: v.optional(v.pipe(v.string(), v.maxLength(160))),
					dashed: v.optional(v.boolean()),
				}),
			),
			start: v.array(id),
			highlights: v.array(v.array(id)),
		}),
		flaw: v.pipe(
			v.object({
				nodeId: v.optional(id),
				from: v.optional(id),
				to: v.optional(id),
			}),
			v.check(
				(f) => !!f.nodeId !== (!!f.from || !!f.to) && !!f.from === !!f.to,
				'flaw must be exactly one nodeId or one from/to pair',
			),
		),
		hint: v.optional(v.pipe(v.string(), v.maxLength(480))),
		whyChosen: str,
		whyOthers: v.pipe(v.array(str), v.minLength(1)),
	}),
	v.object({
		type: v.literal('stageOrder'),
		say,
		question: str,
		caption: str,
		visual: v.object({
			kind: v.picklist(DIAGRAM_KINDS),
			cols: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
			nodes: v.pipe(
				v.array(
					v.object({
						id,
						label: v.pipe(v.string(), v.minLength(1), v.maxLength(240)),
						sub: v.optional(v.pipe(v.string(), v.maxLength(320))),
						region: v.optional(v.picklist(['stack', 'heap'])),
					}),
				),
				v.minLength(1),
			),
			edges: v.array(
				v.object({
					from: id,
					to: id,
					label: v.optional(v.pipe(v.string(), v.maxLength(160))),
					dashed: v.optional(v.boolean()),
				}),
			),
			start: v.array(id),
			highlights: v.array(v.array(id)),
		}),
		solutionOrder: v.pipe(v.array(id), v.minLength(1)),
		why: str,
	}),
	v.object({
		type: v.literal('parsons'),
		say,
		lang: str,
		task: str,
		lines: v.pipe(
			v.array(v.object({ id: kebabId, code: lineCode })),
			v.minLength(3),
		),
		solutionOrder: v.pipe(v.array(kebabId), v.minLength(1)),
		expectedOutput: v.string(),
		normalize: v.optional(normalizeSchema),
		acceptOrders: v.optional(v.array(v.array(kebabId))),
		distractors: v.optional(
			v.array(v.object({ id: kebabId, why: str })),
		),
		explanation: str,
	}),
	v.object({
		type: v.literal('order'),
		say,
		question: str,
		items: v.pipe(
			v.array(
				v.object({
					id: kebabId,
					text: v.pipe(v.string(), v.minLength(1), v.maxLength(320)),
				}),
			),
			v.minLength(3),
		),
		solutionOrder: v.pipe(v.array(kebabId), v.minLength(1)),
		explanation: str,
	}),
	v.object({
		type: v.literal('match'),
		say,
		question: str,
		pairs: v.pipe(
			v.array(
				v.object({
					id: kebabId,
					left: v.pipe(v.string(), v.minLength(1), v.maxLength(240)),
					right: v.pipe(v.string(), v.minLength(1), v.maxLength(320)),
					why: v.optional(v.pipe(v.string(), v.maxLength(480))),
				}),
			),
			v.minLength(2),
		),
		options: v.array(v.string()),
		distractors: v.optional(v.array(v.string())),
		explanation: str,
	}),
v.object({
		type: v.literal('trace'),
		say,
		lang: str,
		code: str,
		expectedOutput: v.string(),
		normalize: v.optional(normalizeSchema),
		frames: v.pipe(
			v.array(
				v.object({
					afterLine: v.number(),
					vars: v.pipe(
						v.array(
							v.object({
								name: str,
								value: v.pipe(v.string(), v.maxLength(160)),
								expr: v.optional(str),
							}),
						),
						v.minLength(1),
					),
					note: v.optional(v.pipe(v.string(), v.maxLength(480))),
				}),
			),
			v.minLength(2),
		),
		questionFrame: v.number(),
		questionVar: str,
		question: str,
		choices: choicesSchema,
		answerIndex: v.number(),
		whyChosen: str,
		whyOthers: v.array(v.string()),
		probeCode: v.optional(v.string()),
	}),
	v.object({
		type: v.literal('spotbug'),
		say,
		lang: str,
		question: str,
		code: str,
		bugLine: v.number(),
		fixedCode: str,
		expectedOutput: v.string(),
		normalize: v.optional(normalizeSchema),
		hint: v.optional(v.pipe(v.string(), v.maxLength(480))),
		explanation: str,
	}),
	v.variant('mode', [
		v.object({
			type: v.literal('recall'),
			say,
			mode: v.literal('choice'),
			template: v.pipe(v.string(), v.minLength(1), v.maxLength(1200)),
			blanks: v.pipe(
				v.array(
					v.object({
						id: kebabId,
						choices: choicesSchema,
						answerIndex: v.number(),
						why: str,
					}),
				),
				v.minLength(1),
			),
			nextConcept: v.nullable(id),
		}),
		v.object({
			type: v.literal('recall'),
			say,
			mode: v.literal('text'),
			template: v.pipe(v.string(), v.minLength(1), v.maxLength(1200)),
			blanks: v.pipe(
				v.array(
					v.object({
						id: kebabId,
						accepted: v.pipe(
							v.array(v.pipe(v.string(), v.minLength(1), v.maxLength(240))),
							v.minLength(1),
						),
						model: v.pipe(v.string(), v.minLength(1), v.maxLength(480)),
						hint: v.optional(v.pipe(v.string(), v.maxLength(480))),
					}),
				),
				v.minLength(1),
			),
			normalize: v.optional(
				v.object({
					caseFold: v.optional(v.boolean()),
					stripPunctuation: v.optional(v.boolean()),
				}),
			),
			nextConcept: v.nullable(id),
		}),
	]),
	v.object({
		type: v.literal('recap'),
		say,
		bullets: v.pipe(v.array(v.string()), v.minLength(3)),
		nextConcept: v.nullable(id),
	}),
]);

// Step variant names, exported for the content checker's unused-capability
// advisory. stepSchema above is the source of truth; the two guards below make
// a drift between this list and the variant union a compile error.
type StepTypeFromSchema = v.InferOutput<typeof stepSchema>['type'];
export const STEP_TYPES = [
	'say', 'showCode', 'predict', 'quiz', 'run', 'fill', 'edit', 'diagram', 'labelDiagram',
	'diagramSpotbug', 'stageOrder', 'parsons', 'order', 'match', 'trace', 'spotbug', 'recall', 'recap',
] as const satisfies readonly StepTypeFromSchema[];
type _StepTypesNotMissing = Exclude<StepTypeFromSchema, (typeof STEP_TYPES)[number]> extends never ? true : never;
type _StepTypesNotExtra = Exclude<(typeof STEP_TYPES)[number], StepTypeFromSchema> extends never ? true : never;
// Consumed so drift between STEP_TYPES and the variant union fails type-check.
const _stepTypesDriftGuard: _StepTypesNotMissing & _StepTypesNotExtra = true;
void _stepTypesDriftGuard;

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
	modules: v.array(kebabId),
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
			// Additive (schema stays 1): optional per-concept test-out probe lesson.
			probeLessonId: v.optional(id),
		}),
	),
	lessons: v.array(kebabId),
});

export const lessonSchema = v.object({
	schema: v.literal(1),
	id,
	title: str,
	concept: id,
	// Additive (schema stays 1): true when this lesson is a concept test-out probe.
	probe: v.optional(v.boolean()),
	// Additive (schema stays 1): present when this lesson runs as a timed exam (see AUTHORING.md section 12).
	exam: v.optional(
		v.object({
			timeLimitMinutes: v.pipe(v.number(), v.minValue(1), v.maxValue(180)),
			passPercent: v.pipe(v.number(), v.minValue(1), v.maxValue(100)),
		}),
	),
	prerequisites: v.array(id),
	// Authored-content caps removed: no maximum on minutes or steps. Minimums and the checker sequence rules still apply.
	minutes: v.pipe(v.number(), v.minValue(1)),
	steps: v.pipe(v.array(stepSchema), v.minLength(1)),
	sources: v.pipe(
		v.array(
			v.pipe(
				v.string(),
				v.minLength(1),
				v.check((s) => {
					try {
						return new URL(s).protocol === 'https:';
					} catch {
						return false;
					}
				}, 'source must be an https URL'),
			),
		),
		v.minLength(1),
	),
});

export { v };
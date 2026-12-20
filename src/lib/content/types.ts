export type StepBase = { say: string };

// Server-tokenized display code (see highlight.server.ts). Lines parallel
// code.split('\n'); each token carries its light-theme color and, when it
// differs, its dark-theme color. Absent on steps the server did not
// tokenize (unknown language, editors, old payloads): render plain.
export type HighlightToken = { text: string; light: string; dark?: string };
export type HighlightedCode = { lines: HighlightToken[][] };

export type SayStep = StepBase & { type: 'say' };
export type FocusRange = { lines: [number, number]; note: string; goal?: string };
export type ShowCodeStep = StepBase & { type: 'showCode'; lang: string; code: string; highlightedCode?: HighlightedCode; expectedOutput?: string; normalize?: Normalize; focus: FocusRange[] };
export type PredictStep = StepBase & { type: 'predict'; lang: string; code: string; highlightedCode?: HighlightedCode; question: string; choices: string[]; answerIndex: number; whyChosen: string; whyOthers: string[]; acceptOutputs?: string[]; normalize?: Normalize };
export type QuizStep = StepBase & { type: 'quiz'; question: string; choices: string[]; answerIndex: number; whyChosen: string; whyOthers: string[] };
export type RunStep = StepBase & { type: 'run'; lang: string; code: string; highlightedCode?: HighlightedCode; expectedOutput: string; note: string; acceptOutputs?: string[]; normalize?: Normalize; argv?: string[]; stdin?: string };
export type Normalize = { trim?: boolean; sortLines?: boolean; numericTolerance?: number | null };
// Fill highlightedCode tokenizes code with each {{id}} blank replaced by the word `blank`; the client splits token text on those spans. Per-line/per-item/per-pair highlight fields below are single-snippet HighlightedCode values parallel to their text.
export type FillStep = StepBase & { type: 'fill'; code: string; highlightedCode?: HighlightedCode; expectedOutput: string; acceptOutputs?: string[]; normalize?: Normalize; blanks: { id: string; choices: string[]; answerIndex: number; why: string }[] };
export type EditTestGroup = { name: string; files: Record<string, string> };
// Exactly one representation per edit step (schema XOR rule + checker): legacy
// single-file starter/solution, or files-mode starterFiles/solutionFiles.
export type EditDemoInput = { id: string; label: string; default?: string };
// Runnable demo main for library-style edit steps with no entrypoint of their
// own. main reads stdin lines (one per inputs entry, in order), calls the
// lesson code, and prints the result. See schema.ts demoSchema.
export type EditDemo = { main: string; inputs?: EditDemoInput[] };
export type EditLegacyStep = StepBase & { type: 'edit'; lang: string; starter: string; task: string; solution: string; tests: EditTestGroup[]; demo?: EditDemo };
export type EditFilesStep = StepBase & { type: 'edit'; lang: string; starterFiles: Record<string, string>; solutionFiles: Record<string, string>; task: string; tests: EditTestGroup[]; demo?: EditDemo };
export type EditStep = EditLegacyStep | EditFilesStep;
export function isFilesEdit(step: EditStep): step is EditFilesStep {
	return 'starterFiles' in step;
}
export type DiagramVisual = { kind: string; cols?: number; nodes: { id: string; label: string; sub?: string; region?: 'stack' | 'heap' }[]; edges: { from: string; to: string; label?: string; dashed?: boolean }[]; start: string[]; highlights: string[][] };
export type DiagramStep = StepBase & { type: 'diagram'; caption: string; stageNotes?: string[]; animate?: boolean; visual: DiagramVisual };
export type LabelDiagramStep = StepBase & { type: 'labelDiagram'; question: string; caption: string; visual: DiagramVisual; distractors?: string[]; why: string };
export type DiagramSpotbugStep = StepBase & { type: 'diagramSpotbug'; question: string; caption: string; visual: DiagramVisual; flaw: { nodeId?: string; from?: string; to?: string }; hint?: string; whyChosen: string; whyOthers: string[] };
export type StageOrderStep = StepBase & { type: 'stageOrder'; question: string; caption: string; visual: DiagramVisual; solutionOrder: string[]; why: string };
export type ParsonsStep = StepBase & { type: 'parsons'; lang: string; task: string; lines: { id: string; code: string; highlightedCode?: HighlightedCode }[]; solutionOrder: string[]; expectedOutput: string; normalize?: Normalize; acceptOrders?: string[][]; distractors?: { id: string; why: string }[]; explanation: string };
export type OrderStep = StepBase & { type: 'order'; question: string; items: { id: string; text: string; highlightedCode?: HighlightedCode }[]; solutionOrder: string[]; explanation: string };
export type MatchStep = StepBase & { type: 'match'; question: string; pairs: { id: string; left: string; right: string; why?: string; highlightedLeft?: HighlightedCode; highlightedRight?: HighlightedCode }[]; options: string[]; distractors?: string[]; explanation: string };
export type TraceFrameVar = { name: string; value: string; expr?: string };
export type TraceFrame = { afterLine: number; vars: TraceFrameVar[]; note?: string };
export type TraceStep = StepBase & { type: 'trace'; lang: string; code: string; highlightedCode?: HighlightedCode; expectedOutput: string; normalize?: Normalize; frames: TraceFrame[]; questionFrame: number; questionVar: string; question: string; choices: string[]; answerIndex: number; whyChosen: string; whyOthers: string[]; probeCode?: string };
export type SpotbugStep = StepBase & { type: 'spotbug'; lang: string; question: string; code: string; highlightedCode?: HighlightedCode; bugLine: number; fixedCode: string; expectedOutput: string; normalize?: Normalize; hint?: string; explanation: string };
export type RecallNormalize = { caseFold?: boolean; stripPunctuation?: boolean };
export type RecallChoiceBlank = { id: string; choices: string[]; answerIndex: number; why: string };
export type RecallTextBlank = { id: string; accepted: string[]; model: string; hint?: string };
export type RecallChoiceStep = StepBase & { type: 'recall'; mode: 'choice'; template: string; blanks: RecallChoiceBlank[]; nextConcept: string | null };
export type RecallTextStep = StepBase & { type: 'recall'; mode: 'text'; template: string; blanks: RecallTextBlank[]; normalize?: RecallNormalize; nextConcept: string | null };
export type RecallStep = RecallChoiceStep | RecallTextStep;
export type RecapStep = StepBase & { type: 'recap'; bullets: string[]; nextConcept: string | null };
export type Step = SayStep | ShowCodeStep | PredictStep | QuizStep | RunStep | FillStep | EditStep | DiagramStep | ParsonsStep | OrderStep | MatchStep | RecapStep | TraceStep | SpotbugStep | RecallStep | LabelDiagramStep | DiagramSpotbugStep | StageOrderStep;

export type Track = { schema: number; id: string; title: string; languageVersion: string; profile: string; modules: string[] };
export type Concept = { id: string; title: string; prerequisites: string[]; probeLessonId?: string };
export type Module = { schema: number; id: string; title: string; outcome: string; concepts: Concept[]; lessons: string[] };
export type Lesson = { schema: number; id: string; title: string; concept: string; probe?: boolean; exam?: { timeLimitMinutes: number; passPercent: number }; prerequisites: string[]; minutes: number; steps: Step[]; sources: string[] };

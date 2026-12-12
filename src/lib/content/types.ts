export type StepBase = { say: string };

export type SayStep = StepBase & { type: 'say' };
export type FocusRange = { lines: [number, number]; note: string };
export type ShowCodeStep = StepBase & { type: 'showCode'; lang: string; code: string; expectedOutput?: string; normalize?: Normalize; focus: FocusRange[] };
export type PredictStep = StepBase & { type: 'predict'; lang: string; code: string; question: string; choices: string[]; answerIndex: number; whyChosen: string; whyOthers: string[]; acceptOutputs?: string[]; normalize?: Normalize };
export type QuizStep = StepBase & { type: 'quiz'; question: string; choices: string[]; answerIndex: number; whyChosen: string; whyOthers: string[] };
export type RunStep = StepBase & { type: 'run'; lang: string; code: string; expectedOutput: string; note: string; acceptOutputs?: string[]; normalize?: Normalize };
export type Normalize = { trim?: boolean; sortLines?: boolean; numericTolerance?: number | null };
export type FillStep = StepBase & { type: 'fill'; code: string; expectedOutput: string; acceptOutputs?: string[]; normalize?: Normalize; blanks: { id: string; choices: string[]; answerIndex: number; why: string }[] };
export type EditStep = StepBase & { type: 'edit'; lang: string; starter: string; task: string; solution: string; tests: { name: string; files: Record<string, string> }[] };
export type DiagramStep = StepBase & { type: 'diagram'; caption: string; visual: { kind: string; nodes: { id: string; label: string; sub?: string }[]; edges: { from: string; to: string; label?: string }[]; start: string[]; highlights: string[][] } };
export type RecapStep = StepBase & { type: 'recap'; bullets: string[]; nextConcept: string | null };
export type Step = SayStep | ShowCodeStep | PredictStep | QuizStep | RunStep | FillStep | EditStep | DiagramStep | RecapStep;

export type Track = { schema: number; id: string; title: string; languageVersion: string; profile: string; modules: string[] };
export type Concept = { id: string; title: string; prerequisites: string[] };
export type Module = { schema: number; id: string; title: string; outcome: string; concepts: Concept[]; lessons: string[] };
export type Lesson = { schema: number; id: string; title: string; concept: string; prerequisites: string[]; minutes: number; steps: Step[]; sources: string[] };

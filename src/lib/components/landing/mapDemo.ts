import type { HighlightedCode } from "#lib/content/types";

export interface MapDemoData {
  trackId: string;
  trackTitle: string;
  moduleTitle: string;
  lessonId: string;
  lessonTitle: string;
  lessonNumber: number;
  lessonTotal: number;
  stepNumber: number;
  stepTotal: number;
  minutes: number;
  lang: string;
  code: string;
  highlightedCode: HighlightedCode | null;
  question: string;
  choices: string[];
  answerIndex: number;
  whyChosen: string;
  whyOthers: string[];
}

<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type { Lesson } from '../../content/types';
	import type { AnswerRecord } from '../../progress/exportImport';
	import {
		answerKey,
		getAnswerRecord,
		getFinishedRecord,
		putAnswerRecord,
		putFinishedRecord
	} from '../../progress/store';
	import SayStep from './SayStep.svelte';
	import ShowCodeStep from './ShowCodeStep.svelte';
	import PredictStep from './PredictStep.svelte';
	import QuizStep from './QuizStep.svelte';
	import RunStep from './RunStep.svelte';
	import FillStep from './FillStep.svelte';
	import EditStep from './EditStep.svelte';
	import DiagramStep from './DiagramStep.svelte';
	import RecapStep from './RecapStep.svelte';
	import ParsonsStep from './ParsonsStep.svelte';
	import OrderStep from './OrderStep.svelte';
	import MatchStep from './MatchStep.svelte';
	import TraceStep from './TraceStep.svelte';
	import SpotbugStep from './SpotbugStep.svelte';
	import RecallStep from './RecallStep.svelte';
	import { normalizeRecallAnswer } from './feedback';
	import ThemeToggle from '../ThemeToggle.svelte';

	let {
		lesson,
		trackId,
		trackTitle,
		recordProgress = true,
		nextLesson = null,
		moduleHref = '/',
		moduleTitle = ''
	}: {
		lesson: Lesson;
		trackId: string;
		trackTitle?: string;
		recordProgress?: boolean;
		nextLesson?: { href: string; title: string } | null;
		moduleHref?: string;
		moduleTitle?: string;
	} = $props();

	const fullLessonKey = $derived(trackId + '/' + lesson.id);
	let hydrated = false;
	let saveTimer: ReturnType<typeof setTimeout> | undefined;

	function currentAnswerRecord(stepIndex: number): AnswerRecord {
		const record: AnswerRecord = { id: answerKey(fullLessonKey, stepIndex), updatedAt: new Date().toISOString() };
		if (picked[stepIndex] !== undefined) record.picked = picked[stepIndex];
		const s = lesson.steps[stepIndex];
		if (s?.type === 'fill' && fillAnswers[stepIndex]) record.fill = { ...fillAnswers[stepIndex] };
		if (s?.type === 'edit' && editText[stepIndex] !== undefined) record.editorText = editText[stepIndex];
		if ((s?.type === 'parsons' || s?.type === 'order') && placedByStep[stepIndex] !== undefined) record.order = [...placedByStep[stepIndex]];
		if ((s?.type === 'parsons' || s?.type === 'order') && reorderRevealed[stepIndex]) record.revealed = true;
		if (s?.type === 'match' && matchSelections[stepIndex] && Object.keys(matchSelections[stepIndex]).length > 0) record.pairs = { ...matchSelections[stepIndex] };
		if (s?.type === 'match' && matchRevealed[stepIndex]) record.revealed = true;
		if (s?.type === 'spotbug' && spotLineByStep[stepIndex] !== undefined) record.spotLine = spotLineByStep[stepIndex];
		if (s?.type === 'spotbug' && spotRevealed[stepIndex]) record.revealed = true;
		if (s?.type === 'recall' && s.mode === 'choice' && recallChoiceByStep[stepIndex] && Object.keys(recallChoiceByStep[stepIndex]).length > 0) record.recallChoice = { ...recallChoiceByStep[stepIndex] };
		if (s?.type === 'recall' && s.mode === 'text' && recallTextByStep[stepIndex] && Object.keys(recallTextByStep[stepIndex]).length > 0) record.recallText = { ...recallTextByStep[stepIndex] };
		if (s?.type === 'recall' && recallRevealed[stepIndex]) record.revealed = true;
		return record;
	}

	function persistNow(stepIndex: number): void {
		if (!recordProgress || !hydrated) return;
		void putAnswerRecord(currentAnswerRecord(stepIndex)).catch(() => {});
	}

	function schedulePersist(stepIndex: number): void {
		if (!recordProgress || !hydrated) return;
		if (saveTimer) clearTimeout(saveTimer);
		saveTimer = setTimeout(() => {
			saveTimer = undefined;
			persistNow(stepIndex);
		}, 300);
	}

	function flushPersist(stepIndex: number): void {
		if (saveTimer) {
			clearTimeout(saveTimer);
			saveTimer = undefined;
		}
		persistNow(stepIndex);
	}

	async function finishLesson(): Promise<void> {
		if (finished) return;
		if (recordProgress) {
			const skipped: number[] = [];
			const attested: number[] = [];
			const verified: number[] = [];
			lesson.steps.forEach((s, i) => {
				if (s.type === 'fill' && fillSkipped[i]) skipped.push(i);
				if ((s.type === 'parsons' || s.type === 'order') && reorderSkipped[i]) skipped.push(i);
				if (s.type === 'match' && matchSkipped[i]) skipped.push(i);
				if (s.type === 'spotbug' && spotSkipped[i]) skipped.push(i);
				if (s.type === 'recall' && recallSkipped[i]) skipped.push(i);
				if (s.type === 'edit') {
					if (editSkipped[i]) skipped.push(i);
					if (editAttested[i]) attested.push(i);
					if (editVerified[i]) verified.push(i);
				}
			});
			try {
				const existing = await getFinishedRecord(fullLessonKey);
				const merge = (a: number[], b: number[]) => [...new Set([...a, ...b])].sort((x, y) => x - y);
				await putFinishedRecord({
					id: fullLessonKey,
					finishedAt: existing?.finishedAt ?? new Date().toISOString(),
					skipped: merge(existing?.skipped ?? [], skipped),
					attested: merge(existing?.attested ?? [], attested),
					verified: merge(existing?.verified ?? [], verified)
				});
			} catch {
				// Storage unavailable: finishing still shows for this visit.
			}
		}
		finished = true;
	}

	onMount(async () => {
		if (!recordProgress) return;
		try {
			const [fin, ...answers] = await Promise.all([
				getFinishedRecord(fullLessonKey),
				...lesson.steps.map((_, i) => getAnswerRecord(answerKey(fullLessonKey, i)))
			]);
			answers.forEach((rec, i) => {
				if (!rec) return;
				if (rec.picked !== undefined) picked[i] = rec.picked;
				if (rec.fill) fillAnswers[i] = { ...rec.fill };
				if (rec.editorText !== undefined) editText[i] = rec.editorText;
				const hs = lesson.steps[i];
				if (rec.order !== undefined && (hs?.type === 'parsons' || hs?.type === 'order')) placedByStep[i] = [...rec.order];
				if (rec.pairs !== undefined && hs?.type === 'match') matchSelections[i] = { ...rec.pairs };
				if (rec.revealed && (hs?.type === 'parsons' || hs?.type === 'order')) {
					reorderRevealed[i] = true;
					placedByStep[i] = [...hs.solutionOrder];
				}
				if (rec.revealed && hs?.type === 'match') {
					matchRevealed[i] = true;
					matchSelections[i] = Object.fromEntries(hs.pairs.map((pr) => [pr.id, pr.right]));
				}
				if (rec.spotLine !== undefined && hs?.type === 'spotbug') spotLineByStep[i] = rec.spotLine;
				if (rec.revealed && hs?.type === 'spotbug') {
					spotRevealed[i] = true;
					spotLineByStep[i] = hs.bugLine;
				}
				if (rec.recallChoice !== undefined && hs?.type === 'recall') recallChoiceByStep[i] = { ...rec.recallChoice };
				if (rec.recallText !== undefined && hs?.type === 'recall') recallTextByStep[i] = { ...rec.recallText };
				if (rec.revealed && hs?.type === 'recall') {
					recallRevealed[i] = true;
					if (hs.mode === 'choice') recallChoiceByStep[i] = Object.fromEntries(hs.blanks.map((b) => [b.id, b.answerIndex]));
					else recallTextByStep[i] = Object.fromEntries(hs.blanks.map((b) => [b.id, b.model]));
				}
			});
			if (fin) {
				finished = true;
				for (const i of fin.skipped) {
					const s = lesson.steps[i];
					if (s?.type === 'fill') fillSkipped[i] = true;
					else if (s?.type === 'edit') editSkipped[i] = true;
					else if (s?.type === 'parsons' || s?.type === 'order') reorderSkipped[i] = true;
					else if (s?.type === 'match') matchSkipped[i] = true;
					else if (s?.type === 'spotbug') spotSkipped[i] = true;
					else if (s?.type === 'recall') recallSkipped[i] = true;
				}
				for (const i of fin.attested) editAttested[i] = true;
				for (const i of fin.verified) editVerified[i] = true;
			}
		} catch {
			// IndexedDB unavailable: play on with empty state.
		} finally {
			hydrated = true;
		}
	});

	let index = $state(0);
	let focusIndex = $state(0);
	let diagramStage = $state(0);
	let picked = $state<Record<number, number>>({});
	let fillAnswers = $state<Record<number, Record<string, number>>>({});
	let fillChecked = $state<Record<number, boolean>>({});
	let fillSkipped = $state<Record<number, boolean>>({});
	let editSkipped = $state<Record<number, boolean>>({});
	let editVerified = $state<Record<number, boolean>>({});
	let editAttested = $state<Record<number, boolean>>({});
	let editText = $state<Record<number, string>>({});
	let placedByStep = $state<Record<number, string[]>>({});
	let reorderChecked = $state<Record<number, boolean>>({});
	let reorderRevealed = $state<Record<number, boolean>>({});
	let reorderSkipped = $state<Record<number, boolean>>({});
	let matchSelections = $state<Record<number, Record<string, string>>>({});
	let matchChecked = $state<Record<number, boolean>>({});
	let matchRevealed = $state<Record<number, boolean>>({});
	let matchSkipped = $state<Record<number, boolean>>({});
	let traceStage = $state(0);
	let spotLineByStep = $state<Record<number, number>>({});
	let spotChecked = $state<Record<number, boolean>>({});
	let spotRevealed = $state<Record<number, boolean>>({});
	let spotSkipped = $state<Record<number, boolean>>({});
	let recallChoiceByStep = $state<Record<number, Record<string, number>>>({});
	let recallTextByStep = $state<Record<number, Record<string, string>>>({});
	let recallChecked = $state<Record<number, boolean>>({});
	let recallRevealed = $state<Record<number, boolean>>({});
	let recallSkipped = $state<Record<number, boolean>>({});
		let finished = $state(false);

	// Exam mode: timed lesson, deferred feedback, first-attempt scoring (AUTHORING.md section 12).
	// Normal lessons never take these paths: examMode is false and every branch below stays inert.
	const examMode = $derived(lesson.exam !== undefined);
	const examTimeLimitSeconds = $derived(lesson.exam ? lesson.exam.timeLimitMinutes * 60 : 0);
	const examGradedIndexes = $derived(
		lesson.steps.flatMap((s, i) =>
			['predict', 'quiz', 'fill', 'edit', 'parsons', 'order', 'match', 'trace', 'spotbug', 'recall'].includes(s.type) ? [i] : []
		)
	);
	let examFirstAttempt = $state<Record<number, boolean>>({});
	let examResult = $state<{ percent: number; correct: number; total: number; passed: boolean; timeUsedSeconds: number } | null>(null);
	let remainingSeconds = $state(lesson.exam ? lesson.exam.timeLimitMinutes * 60 : 0);

	function formatClock(totalSeconds: number): string {
		const secs = Math.max(0, Math.floor(totalSeconds));
		return String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
	}

	function placedForStep(stepIndex: number): string[] {
		const s = lesson.steps[stepIndex];
		if (!s || (s.type !== 'parsons' && s.type !== 'order')) return [];
		const stored = placedByStep[stepIndex];
		if (stored !== undefined) return stored;
		return s.type === 'order' ? s.items.map((it) => it.id) : [];
	}

	function fillStepFullyCorrect(stepIndex: number): boolean {
		const s = lesson.steps[stepIndex];
		if (!s || s.type !== 'fill') return false;
		const answers = fillAnswers[stepIndex] ?? {};
		return s.blanks.every((b) => answers[b.id] === b.answerIndex);
	}

	function matchStepFullyCorrect(stepIndex: number): boolean {
		const s = lesson.steps[stepIndex];
		if (!s || s.type !== 'match') return false;
		const selections = matchSelections[stepIndex] ?? {};
		return s.pairs.every((pr) => selections[pr.id] === pr.right);
	}

	// Correctness of the current in-session answer for a graded step.
	// Used as the fallback when no first attempt was recorded (timer expiry, restored picks).
	function stepCurrentlyCorrect(stepIndex: number): boolean {
		const s = lesson.steps[stepIndex];
		if (!s) return false;
		if (s.type === 'predict' || s.type === 'quiz' || s.type === 'trace') return picked[stepIndex] === s.answerIndex;
		if (s.type === 'fill') return fillStepFullyCorrect(stepIndex);
		if (s.type === 'edit') return Boolean(editVerified[stepIndex]);
		if (s.type === 'parsons') return placedMatches(placedForStep(stepIndex), [s.solutionOrder, ...(s.acceptOrders ?? [])]);
		if (s.type === 'order') return placedMatches(placedForStep(stepIndex), [s.solutionOrder]);
		if (s.type === 'match') return matchStepFullyCorrect(stepIndex);
		if (s.type === 'spotbug') return spotLineByStep[stepIndex] === s.bugLine;
		if (s.type === 'recall') return recallStepAllCorrect(stepIndex);
		return false;
	}

	function recordExamAttempt(stepIndex: number, correct: boolean): void {
		if (!examMode) return;
		if (examFirstAttempt[stepIndex] !== undefined) return;
		examFirstAttempt[stepIndex] = correct;
	}

	function isExamStepCorrect(stepIndex: number): boolean {
		const first = examFirstAttempt[stepIndex];
		return first !== undefined ? first : stepCurrentlyCorrect(stepIndex);
	}

	async function submitExam(): Promise<void> {
		if (!examMode || examResult || !lesson.exam) return;
		const gradedTotal = examGradedIndexes.length;
		const correct = examGradedIndexes.filter((i) => isExamStepCorrect(i)).length;
		const percent = gradedTotal > 0 ? Math.round((correct / gradedTotal) * 100) : 0;
		const passed = percent >= lesson.exam.passPercent;
		examResult = { percent, correct, total: gradedTotal, passed, timeUsedSeconds: Math.max(0, examTimeLimitSeconds - remainingSeconds) };
		if (passed) await finishLesson();
	}

	function retryExam(): void {
		if (saveTimer) {
			clearTimeout(saveTimer);
			saveTimer = undefined;
		}
		examResult = null;
		finished = false;
		examFirstAttempt = {};
		picked = {};
		fillAnswers = {};
		fillChecked = {};
		fillSkipped = {};
		editSkipped = {};
		editVerified = {};
		editAttested = {};
		editText = {};
		placedByStep = {};
		reorderChecked = {};
		reorderRevealed = {};
		reorderSkipped = {};
		matchSelections = {};
		matchChecked = {};
		matchRevealed = {};
		matchSkipped = {};
		spotLineByStep = {};
		spotChecked = {};
		spotRevealed = {};
		spotSkipped = {};
		recallChoiceByStep = {};
		recallTextByStep = {};
		recallChecked = {};
		recallRevealed = {};
		recallSkipped = {};
		index = 0;
		focusIndex = 0;
		diagramStage = 0;
		traceStage = 0;
		remainingSeconds = examTimeLimitSeconds;
	}

	$effect(() => {
		if (!examMode || examResult || finished) return;
		const id = setInterval(() => {
			if (examResult) return;
			remainingSeconds = Math.max(0, remainingSeconds - 1);
			if (remainingSeconds <= 0) {
				clearInterval(id);
				flushPersist(index);
				index = lesson.steps.length - 1;
				focusIndex = 0;
				diagramStage = 0;
				traceStage = 0;
				void submitExam();
			}
		}, 1000);
		return () => clearInterval(id);
	});

	const step = $derived(lesson.steps[index]);
	const total = $derived(lesson.steps.length);
	const isLast = $derived(index >= total - 1);

	const fillAllAnswered = $derived.by(() => {
		if (!step || step.type !== 'fill') return false;
		const answers = fillAnswers[index] ?? {};
		return step.blanks.every((b) => answers[b.id] !== undefined);
	});
	const matchAllCorrect = $derived.by(() => {
		if (!step || step.type !== 'match') return false;
		const selections = matchSelections[index] ?? {};
		return step.pairs.every((pr) => selections[pr.id] === pr.right);
	});

	function placedMatches(placed: string[], orders: string[][]): boolean {
		return orders.some((ord) => ord.length === placed.length && ord.every((id, i) => placed[i] === id));
	}
	function effectivePlaced(): string[] {
		if (!step || (step.type !== 'parsons' && step.type !== 'order')) return [];
		const stored = placedByStep[index];
		if (stored !== undefined) return stored;
		return step.type === 'order' ? step.items.map((it) => it.id) : [];
	}

	function recallStepAllCorrect(stepIndex: number): boolean {
		const s = lesson.steps[stepIndex];
		if (!s || s.type !== 'recall') return false;
		if (s.mode === 'choice') {
			const answers = recallChoiceByStep[stepIndex] ?? {};
			return s.blanks.every((b) => answers[b.id] === b.answerIndex);
		}
		return s.blanks.every((b) => {
			const norm = normalizeRecallAnswer(recallTextByStep[stepIndex]?.[b.id] ?? '', s.normalize);
			return norm !== '' && b.accepted.some((a) => normalizeRecallAnswer(a, s.normalize) === norm);
		});
	}

	const fillAllCorrect = $derived.by(() => {
		if (!step || step.type !== 'fill') return false;
		const answers = fillAnswers[index] ?? {};
		return step.blanks.every((b) => answers[b.id] === b.answerIndex);
	});

	const canNext = $derived.by(() => {
		if (finished) return false;
		if (!step) return false;
		if (examMode) {
			if (step.type === 'predict' || step.type === 'quiz' || step.type === 'trace') return picked[index] !== undefined;
			if (step.type === 'fill') return Boolean(fillChecked[index]);
			if (step.type === 'edit') return examFirstAttempt[index] !== undefined || Boolean(editVerified[index]);
			if (step.type === 'parsons' || step.type === 'order') return Boolean(reorderChecked[index]);
			if (step.type === 'match') return Boolean(matchChecked[index]);
			if (step.type === 'spotbug') return Boolean(spotChecked[index]);
			if (step.type === 'recall') return Boolean(recallChecked[index]);
			if (step.type === 'recap') return false;
			return true;
		}
		if (step.type === 'predict' || step.type === 'quiz' || step.type === 'trace') return picked[index] !== undefined;
		if (step.type === 'spotbug') return Boolean(spotSkipped[index]) || Boolean(spotRevealed[index]) || (Boolean(spotChecked[index]) && spotLineByStep[index] === step.bugLine);
		if (step.type === 'recall') return Boolean(recallSkipped[index]) || Boolean(recallRevealed[index]) || (Boolean(recallChecked[index]) && recallStepAllCorrect(index));
		if (step.type === 'fill') return Boolean(fillSkipped[index]) || (Boolean(fillChecked[index]) && fillAllCorrect);
		if (step.type === 'edit') return Boolean(editSkipped[index]) || Boolean(editVerified[index]) || Boolean(editAttested[index]);
		if (step.type === 'parsons')
			return (
				Boolean(reorderSkipped[index]) ||
				Boolean(reorderRevealed[index]) ||
				(Boolean(reorderChecked[index]) && placedMatches(effectivePlaced(), [step.solutionOrder, ...(step.acceptOrders ?? [])]))
			);
		if (step.type === 'order')
			return (
				Boolean(reorderSkipped[index]) ||
				Boolean(reorderRevealed[index]) ||
				(Boolean(reorderChecked[index]) && placedMatches(effectivePlaced(), [step.solutionOrder]))
			);
		if (step.type === 'match') return Boolean(matchSkipped[index]) || Boolean(matchRevealed[index]) || (Boolean(matchChecked[index]) && matchAllCorrect);
		if (step.type === 'recap') return false;
		return true;
	});

	const traceMaxStage = $derived(step && step.type === 'trace' ? Math.max(0, step.frames.length - 1) : 0);
	const diagramMaxStage = $derived(step && step.type === 'diagram' ? step.visual.highlights.length : 0);
	const showCodeMax = $derived(step && step.type === 'showCode' ? Math.max(0, step.focus.length - 1) : 0);

	const isSubStageStep = $derived(step?.type === 'showCode' || step?.type === 'diagram' || step?.type === 'trace');
	const subStage = $derived.by(() => {
		if (step?.type === 'showCode') return focusIndex;
		if (step?.type === 'diagram') return diagramStage;
		if (step?.type === 'trace') return traceStage;
		return 0;
	});
	const subMax = $derived.by(() => {
		if (step?.type === 'showCode') return showCodeMax;
		if (step?.type === 'diagram') return diagramMaxStage;
		if (step?.type === 'trace') return traceMaxStage;
		return 0;
	});
	const progressPercent = $derived.by(() => {
		if (total <= 0) return 0;
		const fraction = isSubStageStep ? (index + (subStage + 1) / (subMax + 1)) / total : (index + 1) / total;
		return Math.min(100, Math.max(0, fraction * 100));
	});
	const counterText = $derived.by(() => {
		const base = 'Step ' + (index + 1) + ' of ' + total;
		if (isSubStageStep && subMax + 1 > 1) return base + ' \u00b7 part ' + (subStage + 1) + ' of ' + (subMax + 1);
		return base;
	});
	const shortCounterText = $derived.by(() => {
		const base = (index + 1) + '/' + total;
		if (isSubStageStep && subMax + 1 > 1) return base + ' \u00b7 ' + (subStage + 1) + '/' + (subMax + 1);
		return base;
	});
	const breadcrumbTrack = $derived(trackTitle && trackTitle.trim() ? trackTitle : trackId);
	const breadcrumbText = $derived(moduleTitle ? breadcrumbTrack + ' \u00b7 ' + moduleTitle : breadcrumbTrack);

	let stepEl: HTMLDivElement | undefined;
	let lastFocusedIndex = -1;
	$effect(() => {
		const current = index;
		if (lastFocusedIndex === -1) {
			lastFocusedIndex = current;
			return;
		}
		if (current === lastFocusedIndex) return;
		lastFocusedIndex = current;
		void tick().then(() => {
			if (!stepEl) return;
			stepEl.focus({ preventScroll: true });
			stepEl.scrollIntoView({ block: 'start' });
		});
	});

	function advance() {
		if (examResult) return;
		if (finished || !step) return;
		if (step.type === 'trace' && traceStage < traceMaxStage) {
			traceStage++;
			return;
		}
		if (!canNext) return;
		if (step.type === 'showCode' && focusIndex < showCodeMax) {
			focusIndex++;
			return;
		}
		if (step.type === 'diagram' && diagramStage < diagramMaxStage) {
			diagramStage++;
			return;
		}
		if (index < total - 1) {
			flushPersist(index);
			index++;
			focusIndex = 0;
			diagramStage = 0;
			traceStage = 0;
		}
	}

	function back() {
		if (examResult) return;
		if (finished) return;
		if (step?.type === 'showCode' && focusIndex > 0) {
			focusIndex--;
			return;
		}
		if (step?.type === 'diagram' && diagramStage > 0) {
			diagramStage--;
			return;
		}
		if (step?.type === 'trace' && traceStage > 0) {
			traceStage--;
			return;
		}
		if (index > 0) {
			flushPersist(index);
			index--;
			focusIndex = 0;
			diagramStage = 0;
			traceStage = 0;
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target as HTMLElement | null;
		if (target) {
			const tag = target.tagName;
			if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
			if (target.isContentEditable) return;
			if (target.closest('button, [role="radio"], a')) return;
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			const primary = stepEl?.querySelector<HTMLElement>('[data-primary-action]');
			if (primary) {
				primary.click();
				return;
			}
			advance();
		} else if (event.key === 'ArrowRight') {
			event.preventDefault();
			advance();
		} else if (event.key === 'ArrowLeft') {
			event.preventDefault();
			back();
		} else if (event.key === ' ' || event.key === 'Spacebar') {
			event.preventDefault();
			advance();
		}
	}

	function setFillAnswer(stepIndex: number, blankId: string, choiceIndex: number) {
		if (!fillAnswers[stepIndex]) fillAnswers[stepIndex] = {};
		fillAnswers[stepIndex][blankId] = choiceIndex;
		schedulePersist(stepIndex);
	}
	function setEditText(stepIndex: number, text: string) {
		editText[stepIndex] = text;
		schedulePersist(stepIndex);
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<section class="mx-auto w-full max-w-3xl min-w-0 overflow-x-hidden px-4 pb-6">
	<header class="sticky top-0 z-20 -mx-4 border-b border-neutral-200 dark:border-pine-800 bg-white/95 dark:bg-pine-900/95 px-4 py-3 backdrop-blur">
		<div class="flex items-center gap-3">
			<a
				href={moduleHref}
				aria-label="Exit lesson"
				class="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
			><span aria-hidden="true">←</span><span class="hidden sm:inline">&nbsp;Exit</span></a>
			<div class="min-w-0 flex-1">
				<h1 class="flex flex-wrap items-center gap-2 text-base font-semibold sm:text-lg">
					<span class="truncate">{lesson.title}</span>
					{#if lesson.probe}
						<span class="rounded-full bg-amber-300 px-2 py-0.5 text-xs font-bold tracking-wide text-amber-950 uppercase">Test out</span>{/if}{#if lesson.exam}<span class="rounded-full bg-red-700 px-2 py-0.5 text-xs font-bold tracking-wide text-white uppercase">Exam</span>
					{/if}
				</h1>
				<p class="truncate text-xs text-neutral-600 dark:text-neutral-400">{breadcrumbText} · about {lesson.minutes} minutes</p>
			</div>
			<div class="flex shrink-0 items-center gap-2">
				{#if examMode}
					<p class="shrink-0 text-sm font-semibold tabular-nums {remainingSeconds <= 60 ? 'text-red-700 dark:text-red-300' : 'text-neutral-800 dark:text-neutral-100'}" aria-hidden="true">{formatClock(remainingSeconds)}</p>
					<span aria-live="polite" class="sr-only">{remainingSeconds === 60 ? 'One minute remaining.' : ''}</span>
				{/if}
				<p class="text-xs whitespace-nowrap text-neutral-600 dark:text-neutral-400 sm:text-sm"><span class="sm:hidden">{shortCounterText}</span><span class="hidden sm:inline">{counterText}</span></p>
				<ThemeToggle />
			</div>
		</div>
		<div
			class="mt-2 h-1.5 overflow-hidden rounded bg-neutral-200 dark:bg-pine-800"
			role="progressbar"
			aria-valuenow={Math.round(progressPercent)}
			aria-valuemin={0}
			aria-valuemax={100}
			aria-label="Lesson progress"
		>
			<div class="h-1.5 rounded bg-emerald-700 transition-all motion-reduce:transition-none" style="width: {progressPercent}%"></div>
		</div>
	</header>

	<div bind:this={stepEl} tabindex="-1" class="mt-6 min-w-0 scroll-mt-24 rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-4 shadow-sm outline-none sm:p-5">
		{#if step}
			{#key index}
				{#if step.type === 'say'}
					<SayStep {step} />
				{:else if step.type === 'showCode'}
					<ShowCodeStep {step} {focusIndex} />
				{:else if step.type === 'predict'}
					<PredictStep examMode
						{step}
						picked={picked[index]}
						name={'predict-' + index}
						onPick={(ci) => {
						picked[index] = ci;
						recordExamAttempt(index, stepCurrentlyCorrect(index));
						schedulePersist(index);
					}}
					/>
				{:else if step.type === 'quiz'}
					<QuizStep examMode
						{step}
						picked={picked[index]}
						name={'quiz-' + index}
						onPick={(ci) => {
						picked[index] = ci;
						recordExamAttempt(index, stepCurrentlyCorrect(index));
						schedulePersist(index);
					}}
					/>
				{:else if step.type === 'fill'}
					<FillStep examMode
						{step}
						answers={fillAnswers[index] ?? {}}
						checked={Boolean(fillChecked[index])}
						skipped={Boolean(fillSkipped[index])}
						onAnswer={(blankId, ci) => setFillAnswer(index, blankId, ci)}
						onCheck={() => {
							fillChecked[index] = true;
							recordExamAttempt(index, stepCurrentlyCorrect(index));
							flushPersist(index);
						}}
						onSkip={() => {
							fillSkipped[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === 'edit'}
					<EditStep examMode onCheckAttempt={(passed) => recordExamAttempt(index, passed)}
						{step}
						value={editText[index] ?? step.starter}
						skipped={Boolean(editSkipped[index])}
						verified={Boolean(editVerified[index])}
						attested={Boolean(editAttested[index])}
						{trackId}
						{lesson}
						stepIndex={index}
						onText={(text) => setEditText(index, text)}
						onSkip={() => {
							editSkipped[index] = true;
							flushPersist(index);
						}}
						onVerified={() => {
							editVerified[index] = true;
							flushPersist(index);
						}}
						onAttested={() => {
							editAttested[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === 'run'}
					<RunStep {step} />
				{:else if step.type === 'diagram'}
					<DiagramStep {step} stage={diagramStage} onStage={(s) => { diagramStage = s; }} />
				{:else if step.type === 'parsons'}
					<ParsonsStep examMode
						{step}
						placed={placedByStep[index] ?? []}
						checked={Boolean(reorderChecked[index])}
						revealed={Boolean(reorderRevealed[index])}
						skipped={Boolean(reorderSkipped[index])}
						onPlacedChange={(ids) => {
							placedByStep[index] = ids;
							schedulePersist(index);
						}}
						onCheck={() => {
							reorderChecked[index] = true;
							recordExamAttempt(index, stepCurrentlyCorrect(index));
							flushPersist(index);
						}}
						onReveal={() => {
							reorderRevealed[index] = true;
							flushPersist(index);
						}}
						onSkip={() => {
							reorderSkipped[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === 'order'}
					<OrderStep examMode
						{step}
						placed={placedByStep[index] ?? step.items.map((it) => it.id)}
						checked={Boolean(reorderChecked[index])}
						revealed={Boolean(reorderRevealed[index])}
						skipped={Boolean(reorderSkipped[index])}
						onPlacedChange={(ids) => {
							placedByStep[index] = ids;
							schedulePersist(index);
						}}
						onCheck={() => {
							reorderChecked[index] = true;
							recordExamAttempt(index, stepCurrentlyCorrect(index));
							flushPersist(index);
						}}
						onReveal={() => {
							reorderRevealed[index] = true;
							flushPersist(index);
						}}
						onSkip={() => {
							reorderSkipped[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === 'match'}
					<MatchStep examMode
						{step}
						selections={matchSelections[index] ?? {}}
						checked={Boolean(matchChecked[index])}
						revealed={Boolean(matchRevealed[index])}
						skipped={Boolean(matchSkipped[index])}
						onSelect={(pairId, right) => {
							if (!matchSelections[index]) matchSelections[index] = {};
							matchSelections[index][pairId] = right;
							schedulePersist(index);
						}}
						onSelectionsChange={(sels) => {
							matchSelections[index] = { ...sels };
							schedulePersist(index);
						}}
						onCheck={() => {
							matchChecked[index] = true;
							recordExamAttempt(index, stepCurrentlyCorrect(index));
							flushPersist(index);
						}}
						onReveal={() => {
							matchRevealed[index] = true;
							flushPersist(index);
						}}
						onSkip={() => {
							matchSkipped[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === 'trace'}
					<TraceStep examMode
						{step}
						picked={picked[index]}
						name={'trace-' + index}
						stage={traceStage}
						onPick={(ci) => {
							picked[index] = ci;
						recordExamAttempt(index, stepCurrentlyCorrect(index));
							schedulePersist(index);
						}}
					/>
				{:else if step.type === 'spotbug'}
					<SpotbugStep examMode
						{step}
						pickedLine={spotLineByStep[index]}
						checked={Boolean(spotChecked[index])}
						revealed={Boolean(spotRevealed[index])}
						skipped={Boolean(spotSkipped[index])}
						onPick={(line) => {
							spotLineByStep[index] = line;
							schedulePersist(index);
						}}
						onCheck={() => {
							spotChecked[index] = true;
							recordExamAttempt(index, stepCurrentlyCorrect(index));
							flushPersist(index);
						}}
						onReveal={() => {
							spotLineByStep[index] = step.bugLine;
							spotRevealed[index] = true;
							flushPersist(index);
						}}
						onSkip={() => {
							spotSkipped[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === 'recall'}
					<RecallStep examMode submitted={examResult !== null}
						{step}
						choiceAnswers={recallChoiceByStep[index] ?? {}}
						textAnswers={recallTextByStep[index] ?? {}}
						checked={Boolean(recallChecked[index])}
						revealed={Boolean(recallRevealed[index])}
						skipped={Boolean(recallSkipped[index])}
						closing={isLast}
						{finished}
						probe={lesson.probe ?? false}
						sources={lesson.sources}
						onChoice={(blankId, ci) => {
							if (!recallChoiceByStep[index]) recallChoiceByStep[index] = {};
							recallChoiceByStep[index][blankId] = ci;
							schedulePersist(index);
						}}
						onText={(blankId, text) => {
							if (!recallTextByStep[index]) recallTextByStep[index] = {};
							recallTextByStep[index][blankId] = text;
							schedulePersist(index);
						}}
						onCheck={() => {
							recallChecked[index] = true;
							recordExamAttempt(index, stepCurrentlyCorrect(index));
							flushPersist(index);
						}}
						onReveal={() => {
							recallRevealed[index] = true;
							flushPersist(index);
						}}
						onSkip={() => {
							recallSkipped[index] = true;
							flushPersist(index);
						}}
						onFinish={() => void (examMode ? submitExam() : finishLesson())}
					/>
				{:else if step.type === 'recap'}
					<RecapStep {step} {finished} examMode submitted={examResult !== null} probe={lesson.probe ?? false} sources={lesson.sources} onFinish={() => void (examMode ? submitExam() : finishLesson())} />
				{/if}
			{/key}
		{/if}
	</div>

	{#if examResult}
		<section aria-label="Exam result" class="mt-6 rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-4 shadow-sm sm:p-5">
			<h2 class="text-lg font-semibold">{examResult.passed ? 'Exam passed' : 'Exam not passed'}</h2>
			<p class="mt-2">Score: <span class="font-semibold">{examResult.percent}%</span> ({examResult.correct} of {examResult.total} graded steps correct). Pass mark: {lesson.exam?.passPercent}%.</p>
			<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Time used: {formatClock(examResult.timeUsedSeconds)}</p>
		</section>
	{/if}
	{#if finished}
	<footer class="mt-6 flex min-w-0 flex-wrap items-center gap-3">
		{#if nextLesson}<a href={nextLesson.href} class="inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">{#if lesson.probe}Concept tested out · Next lesson: {nextLesson.title}{:else}Next lesson: {nextLesson.title}{/if}</a>{:else if lesson.probe}<p class="inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white">Concept tested out</p>{/if}
		<a href={moduleHref} class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">Back to module</a>
		<a href="/" class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">Home</a>
	</footer>
	{:else if examResult && !examResult.passed}
		<footer class="mt-6 flex min-w-0 flex-wrap items-center gap-3">
			<button type="button" onclick={retryExam} class="inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">Retry exam</button>
			<a href={moduleHref} class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">Back to module</a>
			<a href="/" class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">Home</a>
		</footer>
{:else}
		<footer class="mt-6 flex min-w-0 items-center justify-between gap-3">
			<button
				type="button"
				class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
				disabled={index === 0 && focusIndex === 0 && diagramStage === 0 && traceStage === 0}
				onclick={back}
			>Back</button>
			{#if step?.type === 'fill' && !canNext}
				<p class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400">
					{examMode ? 'Press Check to record your answer; feedback comes when you submit the exam.' : fillAllAnswered ? 'Press Check; correct answers unlock Next.' : 'Answer every blank, then Check.'}
				</p>
			{:else if step?.type === 'edit' && !canNext}
				<p class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400">{examMode ? 'Run Check to record this attempt.' : 'Check, submit as attested, or skip to unlock Next.'}</p>
			{:else if (step?.type === 'parsons' || step?.type === 'order') && !canNext}
				<p class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400">{examMode ? 'Arrange the items, then press Check to record your answer.' : 'Arrange the items, then press Check.'}</p>
			{:else if step?.type === 'match' && !canNext}
				<p class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400">{examMode ? 'Choose a match for every item, then press Check to record your answer.' : 'Choose a match for every item, then press Check.'}</p>
			{:else if step?.type === 'spotbug' && !canNext}
				<p class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400">{examMode ? 'Click the buggy line, then press Check to record your answer.' : 'Click the buggy line, then press Check.'}</p>
			{:else if step?.type === 'recall' && !canNext}
				<p class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400">{examMode ? 'Fill every blank, then press Check to record your answer.' : 'Fill every blank, then press Check.'}</p>
			{:else if (step?.type === 'predict' || step?.type === 'quiz' || step?.type === 'trace') && !canNext}
				<p class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400">Choose an answer to continue.</p>
			{:else}
				<span></span>
			{/if}
			{#if step?.type !== 'recap' && !(step?.type === 'recall' && isLast)}
				<button
					type="button"
					class="inline-flex min-h-11 shrink-0 items-center rounded-lg bg-neutral-900 px-5 py-2 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
					disabled={(!canNext && !(step?.type === 'trace' && traceStage < traceMaxStage)) || isLast}
					onclick={advance}
				>Next</button>
			{:else}
				<span></span>
			{/if}
		</footer>

	{/if}
</section>

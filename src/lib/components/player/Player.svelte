<script lang="ts">
	import { onMount } from 'svelte';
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
	import ThemeToggle from '../ThemeToggle.svelte';

	let {
		lesson,
		trackId,
		recordProgress = true
	}: { lesson: Lesson; trackId: string; recordProgress?: boolean } = $props();

	const fullLessonKey = $derived(trackId + '/' + lesson.id);
	let hydrated = false;
	let saveTimer: ReturnType<typeof setTimeout> | undefined;

	function currentAnswerRecord(stepIndex: number): AnswerRecord {
		const record: AnswerRecord = { id: answerKey(fullLessonKey, stepIndex), updatedAt: new Date().toISOString() };
		if (picked[stepIndex] !== undefined) record.picked = picked[stepIndex];
		const s = lesson.steps[stepIndex];
		if (s?.type === 'fill' && fillAnswers[stepIndex]) record.fill = { ...fillAnswers[stepIndex] };
		if (s?.type === 'edit' && editText[stepIndex] !== undefined) record.editorText = editText[stepIndex];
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
			});
			if (fin) {
				finished = true;
				for (const i of fin.skipped) {
					const s = lesson.steps[i];
					if (s?.type === 'fill') fillSkipped[i] = true;
					else if (s?.type === 'edit') editSkipped[i] = true;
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
	let finished = $state(false);

	const step = $derived(lesson.steps[index]);
	const total = $derived(lesson.steps.length);
	const isLast = $derived(index >= total - 1);

	const fillAllAnswered = $derived.by(() => {
		if (!step || step.type !== 'fill') return false;
		const answers = fillAnswers[index] ?? {};
		return step.blanks.every((b) => answers[b.id] !== undefined);
	});
	const fillAllCorrect = $derived.by(() => {
		if (!step || step.type !== 'fill') return false;
		const answers = fillAnswers[index] ?? {};
		return step.blanks.every((b) => answers[b.id] === b.answerIndex);
	});

	const canNext = $derived.by(() => {
		if (finished) return false;
		if (!step) return false;
		if (step.type === 'predict' || step.type === 'quiz') return picked[index] !== undefined;
		if (step.type === 'fill') return Boolean(fillSkipped[index]) || (Boolean(fillChecked[index]) && fillAllCorrect);
		if (step.type === 'edit') return Boolean(editSkipped[index]) || Boolean(editVerified[index]) || Boolean(editAttested[index]);
		if (step.type === 'recap') return false;
		return true;
	});

	const diagramMaxStage = $derived(step && step.type === 'diagram' ? step.visual.highlights.length : 0);
	const showCodeMax = $derived(step && step.type === 'showCode' ? Math.max(0, step.focus.length - 1) : 0);

	function advance() {
		if (finished || !step || !canNext) return;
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
		}
	}

	function back() {
		if (finished) return;
		if (step?.type === 'showCode' && focusIndex > 0) {
			focusIndex--;
			return;
		}
		if (step?.type === 'diagram' && diagramStage > 0) {
			diagramStage--;
			return;
		}
		if (index > 0) {
			flushPersist(index);
			index--;
			focusIndex = 0;
			diagramStage = 0;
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
		if (event.key === 'ArrowRight') {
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
	<header class="sticky top-0 z-20 -mx-4 border-b border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-neutral-900/95 px-4 py-3 backdrop-blur">
		<div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
			<h1 class="min-w-0 text-2xl font-semibold break-words">{lesson.title}</h1>
			<div class="flex shrink-0 flex-wrap items-center gap-2">
				<p class="text-sm text-neutral-600 dark:text-neutral-400">Step {index + 1} of {total} · about {lesson.minutes} minutes</p>
				<ThemeToggle />
			</div>
		</div>
		<div
			class="mt-3 h-2 overflow-hidden rounded bg-neutral-200 dark:bg-neutral-800"
			role="progressbar"
			aria-valuenow={index + 1}
			aria-valuemin={1}
			aria-valuemax={total}
			aria-label="Lesson progress"
		>
			<div class="h-2 rounded bg-emerald-700 transition-all motion-reduce:transition-none" style="width: {((index + 1) / total) * 100}%"></div>
		</div>
	</header>

	<div class="mt-6 min-w-0 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 shadow-sm sm:p-5">
		{#if step}
			{#key index}
				{#if step.type === 'say'}
					<SayStep {step} />
				{:else if step.type === 'showCode'}
					<ShowCodeStep {step} {focusIndex} />
				{:else if step.type === 'predict'}
					<PredictStep
						{step}
						picked={picked[index]}
						name={'predict-' + index}
						onPick={(ci) => {
						picked[index] = ci;
						schedulePersist(index);
					}}
					/>
				{:else if step.type === 'quiz'}
					<QuizStep
						{step}
						picked={picked[index]}
						name={'quiz-' + index}
						onPick={(ci) => {
						picked[index] = ci;
						schedulePersist(index);
					}}
					/>
				{:else if step.type === 'fill'}
					<FillStep
						{step}
						answers={fillAnswers[index] ?? {}}
						checked={Boolean(fillChecked[index])}
						skipped={Boolean(fillSkipped[index])}
						onAnswer={(blankId, ci) => setFillAnswer(index, blankId, ci)}
						onCheck={() => {
							fillChecked[index] = true;
							flushPersist(index);
						}}
						onSkip={() => {
							fillSkipped[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === 'edit'}
					<EditStep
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
					<DiagramStep {step} stage={diagramStage} />
				{:else if step.type === 'recap'}
					<RecapStep {step} {finished} sources={lesson.sources} onFinish={() => void finishLesson()} />
				{/if}
			{/key}
		{/if}
	</div>

	<footer class="mt-6 flex min-w-0 items-center justify-between gap-3">
		<button
			type="button"
			class="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
			disabled={index === 0 && focusIndex === 0 && diagramStage === 0}
			onclick={back}
		>Back</button>
		{#if step?.type === 'fill' && !canNext}
			<p class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400">
				{fillAllAnswered ? 'Press Check; correct answers unlock Next.' : 'Answer every blank, then Check.'}
			</p>
		{:else if step?.type === 'edit' && !canNext}
			<p class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400">Check, submit as attested, or skip to unlock Next.</p>
		{:else if (step?.type === 'predict' || step?.type === 'quiz') && !canNext}
			<p class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400">Choose an answer to continue.</p>
		{:else}
			<span></span>
		{/if}
		{#if step?.type !== 'recap'}
			<button
				type="button"
				class="shrink-0 rounded-lg bg-neutral-900 px-5 py-2 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
				disabled={!canNext || isLast}
				onclick={advance}
			>Next</button>
		{:else}
			<span></span>
		{/if}
	</footer>
</section>

<script lang="ts">
	import { onMount, tick } from "svelte";
	import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
	import { page } from "$app/state";
	import type { Lesson } from "#lib/content/types";
	import { downloadProgressExport } from "#lib/progress/exportImport";
	import type { AnswerRecord } from "#lib/progress/exportImport";
	import {
		answerKey,
		getAnswerRecord,
		getFinishedRecord,
		putAnswerRecord,
		putFinishedRecord,
		getSettingValue,
		putSettingValue,
		positionKey,
	} from "#lib/progress/store";
	import SayStep from "./SayStep.svelte";
	import ShowCodeStep from "./ShowCodeStep.svelte";
	import PredictStep from "./PredictStep.svelte";
	import QuizStep from "./QuizStep.svelte";
	import RunStep from "./RunStep.svelte";
	import FillStep from "./FillStep.svelte";
	import EditStep from "./EditStep.svelte";
	import DiagramStep from "./DiagramStep.svelte";
	import RecapStep from "./RecapStep.svelte";
	import ParsonsStep from "./ParsonsStep.svelte";
	import OrderStep from "./OrderStep.svelte";
	import MatchStep from "./MatchStep.svelte";
	import LabelDiagramStep from "./LabelDiagramStep.svelte";
	import DiagramSpotbugStep from "./DiagramSpotbugStep.svelte";
	import StageOrderStep from "./StageOrderStep.svelte";
	import TraceStep from "./TraceStep.svelte";
	import SpotbugStep from "./SpotbugStep.svelte";
	import RecallStep from "./RecallStep.svelte";
	import { normalizeRecallAnswer } from "./feedback";
	import {
		canShowAnswer,
		examResume,
		lastSubStageFor,
		reviewStartIndex,
	} from "#lib/progress/logic";
	import AiExplainPanel from "./AiExplainPanel.svelte";
	import { extractStepContext } from "#lib/ai/explain";
	import { runnerStatus } from "#lib/remote/index";
	import { getCompanionToken } from "#lib/runner/clientRun";
	import { companionStatus } from "#lib/runner/companionStatus.svelte";
	import { syncProgressWithCompanion } from "#lib/runner/progressSync";
	import { toast } from "svelte-sonner";
	import { runnerReadyForLanguage } from "#lib/runner/setupHint";
	import SetupHint from "./SetupHint.svelte";
	import { Button } from "#lib/components/ui/button/index.js";

	let {
		lesson,
		trackId,
		trackTitle,
		recordProgress = true,
		nextLesson = null,
		nextConcept = null,
		moduleHref = "/",
		moduleTitle = "",
		embedded = false,
	}: {
		lesson: Lesson;
		trackId: string;
		trackTitle?: string;
		recordProgress?: boolean;
		nextLesson?: { href: string; title: string } | null;
		nextConcept?: { slug: string; title: string; href: string } | null;
		moduleHref?: string;
		moduleTitle?: string;
		embedded?: boolean;
	} = $props();

	// Position setting (item 6): legacy writers stored a bare step number;
	// new writers store this object. Readers accept both.
	type LessonPositionValue =
		| number
		| { step: number; focus?: number; diagram?: number; trace?: number };

	const fullLessonKey = $derived(trackId + "/" + lesson.id);
	let hydrated = $state(false);
	let storageFailed = $state(false);
	let footerHeight = $state(64);

	function noteStorageFailure(): void {
		if (!storageFailed) storageFailed = true;
	}
	let previouslyFinished = $state(false);
	let syncingProgress = $state(false);
	let syncProgressMessage = $state("");
	// Review start (set once at hydration when ?review=1 overrides the entry
	// step on a finished lesson); -1 is no override, banner stays hidden.
	let reviewStartApplied = $state(-1);
	const reviewStartText = $derived.by(() => {
		if (reviewStartApplied < 0) return "";
		const t = lesson.steps[reviewStartApplied]?.type;
		if (t === "recall") return "Review starts at the recall question.";
		if (t === "predict") return "Review starts at the predict question.";
		return "";
	});
	let examStarted = $state(false);
	let examDeadlineEpochMs = $state<number | null>(null);
	let saveTimer: ReturnType<typeof setTimeout> | undefined;

	function currentAnswerRecord(stepIndex: number): AnswerRecord {
		const record: AnswerRecord = {
			id: answerKey(fullLessonKey, stepIndex),
			updatedAt: new Date().toISOString(),
		};
		if (picked[stepIndex] !== undefined) record.picked = picked[stepIndex];
		const s = lesson.steps[stepIndex];
		if (s?.type === "fill" && fillAnswers[stepIndex])
			record.fill = { ...fillAnswers[stepIndex] };
		if (s?.type === "edit" && editText[stepIndex] !== undefined)
			record.editorText = editText[stepIndex];
		if (
			s?.type === "edit" &&
			"starterFiles" in s &&
			editFilesByStep[stepIndex] !== undefined
		)
			record.files = { ...editFilesByStep[stepIndex] };
		if (s?.type === "run" && runArgvByStep[stepIndex] !== undefined)
			record.runArgv = [...runArgvByStep[stepIndex]];
		if (s?.type === "run" && runStdinByStep[stepIndex] !== undefined)
			record.runStdin = runStdinByStep[stepIndex];
		if (
			(s?.type === "parsons" || s?.type === "order") &&
			placedByStep[stepIndex] !== undefined
		)
			record.order = [...placedByStep[stepIndex]];
		if (
			(s?.type === "parsons" || s?.type === "order") &&
			reorderRevealed[stepIndex]
		)
			record.revealed = true;
		if (
			(s?.type === "match" || s?.type === "labelDiagram" || s?.type === "diagramSpotbug" || s?.type === "stageOrder") &&
			matchSelections[stepIndex] &&
			Object.keys(matchSelections[stepIndex]).length > 0
		)
			record.pairs = { ...matchSelections[stepIndex] };
		// (diagramSpotbug shares the match* selection store, key "flaw")
		if (
			(s?.type === "match" || s?.type === "labelDiagram" || s?.type === "diagramSpotbug" || s?.type === "stageOrder") &&
			matchRevealed[stepIndex]
		)
			record.revealed = true;
		if (s?.type === "spotbug" && spotLineByStep[stepIndex] !== undefined)
			record.spotLine = spotLineByStep[stepIndex];
		if (s?.type === "spotbug" && spotRevealed[stepIndex])
			record.revealed = true;
		if (
			s?.type === "recall" &&
			s.mode === "choice" &&
			recallChoiceByStep[stepIndex] &&
			Object.keys(recallChoiceByStep[stepIndex]).length > 0
		)
			record.recallChoice = { ...recallChoiceByStep[stepIndex] };
		if (
			s?.type === "recall" &&
			s.mode === "text" &&
			recallTextByStep[stepIndex] &&
			Object.keys(recallTextByStep[stepIndex]).length > 0
		)
			record.recallText = { ...recallTextByStep[stepIndex] };
		if (s?.type === "recall" && recallRevealed[stepIndex])
			record.revealed = true;
		// L10: persist per-step flags so a reload restores check/skip/attest state.
		const skippedFlag =
			fillSkipped[stepIndex] ??
			editSkipped[stepIndex] ??
			reorderSkipped[stepIndex] ??
			matchSkipped[stepIndex] ??
			spotSkipped[stepIndex] ??
			recallSkipped[stepIndex] ??
			choiceSkipped[stepIndex];
		if (skippedFlag !== undefined) record.skipped = Boolean(skippedFlag);
		const checkedFlag =
			fillChecked[stepIndex] ??
			reorderChecked[stepIndex] ??
			matchChecked[stepIndex] ??
			spotChecked[stepIndex] ??
			recallChecked[stepIndex];
		if (checkedFlag !== undefined) record.checked = Boolean(checkedFlag);
		if (s?.type === "edit") {
			if (editVerified[stepIndex] !== undefined)
				record.verified = Boolean(editVerified[stepIndex]);
			if (editAttested[stepIndex] !== undefined)
				record.attested = Boolean(editAttested[stepIndex]);
			if (editAttestedText[stepIndex] !== undefined)
				record.attestedText = editAttestedText[stepIndex];
			if (editVerifiedText[stepIndex] !== undefined)
				record.verifiedText = editVerifiedText[stepIndex];
		}
		// L7: exam deadline and first-attempt outcome ride on the answer record.
		if (examMode) {
			if (examFirstAttempt[stepIndex] !== undefined)
				record.examFirstAttempt = examFirstAttempt[stepIndex];
			if (examDeadlineEpochMs !== null)
				record.examDeadlineEpochMs = examDeadlineEpochMs;
		}
		return record;
	}

	function persistNow(stepIndex: number): void {
		if (!recordProgress || !hydrated) return;
		void putAnswerRecord(currentAnswerRecord(stepIndex)).catch(() =>
			noteStorageFailure(),
		);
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
				if (
					(s.type === "predict" ||
						s.type === "quiz" ||
						s.type === "trace") &&
					choiceSkipped[i]
				)
					skipped.push(i);
				if (s.type === "fill" && fillSkipped[i]) skipped.push(i);
				if (
					(s.type === "parsons" || s.type === "order") &&
					reorderSkipped[i]
				)
					skipped.push(i);
				if (
					(s.type === "match" || s.type === "labelDiagram" || s.type === "diagramSpotbug" || s.type === "stageOrder") &&
					matchSkipped[i]
				)
					skipped.push(i);
				if (s.type === "spotbug" && spotSkipped[i]) skipped.push(i);
				if (s.type === "recall" && recallSkipped[i]) skipped.push(i);
				if (s.type === "edit") {
					if (editSkipped[i]) skipped.push(i);
					if (editAttested[i]) attested.push(i);
					// Backstop: verified counts only when the current text still
					// equals the snapshot taken at verify time.
					if (
						editVerified[i] &&
						editVerifiedText[i] !== undefined &&
						editVerifiedText[i] === editVerifiedSnapshot(s, i)
					)
						verified.push(i);
				}
			});
			try {
				const existing = await getFinishedRecord(fullLessonKey);
				const merge = (a: number[], b: number[]) =>
					[...new Set([...a, ...b])].sort((x, y) => x - y);
				await putFinishedRecord({
					id: fullLessonKey,
					finishedAt: new Date().toISOString(), // L4: a retake stamps a fresh finish time (merge keeps array unions; the date is latest)
					skipped: merge(existing?.skipped ?? [], skipped),
					attested: merge(existing?.attested ?? [], attested),
					verified: merge(existing?.verified ?? [], verified),
				});
				await putSettingValue(positionKey(fullLessonKey), { step: 0 });
			} catch {
				noteStorageFailure();
				// Storage unavailable: finishing still shows for this visit.
			}
		}
		finished = true;
		// Keep index on a real step at finish: the counter, progress bar,
		// and step lookup all derive from it, so it must never sit past the
		// last step once the lesson is finished.
		index = Math.min(index, Math.max(0, lesson.steps.length - 1));
	}

	async function syncProgressFromComplete(): Promise<void> {
		if (syncingProgress) return;
		if (!getCompanionToken()) {
			syncProgressMessage =
				"Pair the companion first (Companion box in a code step, or Dashboard), then sync here.";
			toast.error(syncProgressMessage);
			return;
		}
		syncingProgress = true;
		syncProgressMessage = "";
		try {
			const result = await syncProgressWithCompanion();
			if (result.kind === "ok") {
				syncProgressMessage =
					"Synced: " +
					result.counts.finished +
					(result.counts.finished === 1
						? " finished lesson, "
						: " finished lessons, ") +
					result.counts.answers +
					(result.counts.answers === 1 ? " answer." : " answers.");
				toast.success(syncProgressMessage);
			} else {
				syncProgressMessage = result.message;
				toast.error(result.message);
			}
		} catch (err) {
			syncProgressMessage =
				"Progress sync failed: " +
				(err instanceof Error ? err.message : String(err));
			toast.error(syncProgressMessage);
		} finally {
			syncingProgress = false;
		}
	}

	onMount(async () => {
		if (!recordProgress) {
			hydrated = true;
			// Fresh exam (no restored record): the gate holds the deadline
			// unset until Start is pressed.
			return;
		}
		let restoredDeadline: number | null = null;
		let expiredOnHydration = false;
		try {
			const [fin, savedPosition, ...answers] = await Promise.all([
				getFinishedRecord(fullLessonKey),
				getSettingValue<LessonPositionValue>(
					positionKey(fullLessonKey),
				),
				...lesson.steps.map((_, i) =>
					getAnswerRecord(answerKey(fullLessonKey, i)),
				),
			]);
			const isIntInRange = (
				v: unknown,
				lo: number,
				hiExclusive: number,
			): v is number =>
				typeof v === "number" &&
				Number.isInteger(v) &&
				v >= lo &&
				v < hiExclusive;
			answers.forEach((rec, i) => {
				if (!rec) return;
				const hs = lesson.steps[i];
				// L14: sanitize hydrated values against this lesson before trusting them.
				if (
					rec.picked !== undefined &&
					hs &&
					(hs.type === "predict" ||
						hs.type === "quiz" ||
						hs.type === "trace") &&
					isIntInRange(rec.picked, 0, hs.choices.length)
				)
					picked[i] = rec.picked;
				if (rec.fill && hs?.type === "fill") {
					const clean: Record<string, number> = {};
					for (const b of hs.blanks) {
						const v = rec.fill[b.id];
						if (isIntInRange(v, 0, b.choices.length))
							clean[b.id] = v;
					}
					if (Object.keys(clean).length > 0) fillAnswers[i] = clean;
				}
				if (rec.editorText !== undefined && hs?.type === "edit")
					editText[i] = rec.editorText;
				if (
					rec.files !== undefined &&
					hs?.type === "edit" &&
					"starterFiles" in hs
				) {
					const cleanFiles: Record<string, string> = {};
					for (const p of Object.keys(hs.starterFiles)) {
						const v = rec.files[p];
						if (typeof v === "string") cleanFiles[p] = v;
					}
					// Stored files merge OVER starter defaults per path, so paths
					// missing from storage render the starter text, not empty.
					editFilesByStep[i] = { ...hs.starterFiles, ...cleanFiles };
				}
				if (
					rec.order !== undefined &&
					hs &&
					(hs.type === "parsons" || hs.type === "order")
				) {
					const known = new Set(
						hs.type === "parsons"
							? hs.lines.map((l) => l.id)
							: hs.items.map((it) => it.id),
					);
					const seen = new Set<string>();
					const cleanOrder = rec.order.filter(
						(id) => known.has(id) && !seen.has(id) && seen.add(id),
					);
					if (cleanOrder.length > 0) placedByStep[i] = cleanOrder;
				}
				const pairsObj =
					rec.pairs !== null &&
					typeof rec.pairs === "object" &&
					!Array.isArray(rec.pairs)
						? (rec.pairs as Record<string, string>)
						: undefined;
				if (pairsObj !== undefined && hs?.type === "match") {
					const knownPairs = new Set(hs.pairs.map((pr) => pr.id));
					const knownRights = new Set(hs.options);
					const cleanPairs: Record<string, string> = {};
					for (const [k, v] of Object.entries(pairsObj))
						if (knownPairs.has(k) && knownRights.has(v))
							cleanPairs[k] = v;
					if (Object.keys(cleanPairs).length > 0)
						matchSelections[i] = cleanPairs;
				}
				if (pairsObj !== undefined && hs?.type === "labelDiagram") {
					const knownNodes = new Set(hs.visual.nodes.map((n) => n.id));
					const knownLabels = new Set([
						...hs.visual.nodes.map((n) => n.label),
						...(hs.distractors ?? []),
					]);
					const cleanPairs: Record<string, string> = {};
					const seenLabels = new Set<string>();
					for (const [k, v] of Object.entries(pairsObj))
						if (knownNodes.has(k) && knownLabels.has(v) && !seenLabels.has(v)) {
							cleanPairs[k] = v;
							seenLabels.add(v);
						}
					if (Object.keys(cleanPairs).length > 0) matchSelections[i] = cleanPairs;
				}
				if (pairsObj !== undefined && hs?.type === "diagramSpotbug") {
					const flawPick = pairsObj["flaw"];
					const nodeIds = new Set(hs.visual.nodes.map((n) => n.id));
					const edgeKeys = new Set(
						hs.visual.edges.map((e) => e.from + "->" + e.to),
					);
					if (
						typeof flawPick === "string" &&
						(nodeIds.has(flawPick) || edgeKeys.has(flawPick))
					)
						matchSelections[i] = { flaw: flawPick };
				}
				if (pairsObj !== undefined && hs?.type === "stageOrder") {
					const nodeIds = new Set(hs.visual.nodes.map((n) => n.id));
					const n = hs.visual.nodes.length;
					const surviving: Array<[string, number]> = [];
					for (const [k, v] of Object.entries(pairsObj)) {
						const num = Number(v);
						if (nodeIds.has(k) && Number.isFinite(num) && num >= 1 && num <= n)
							surviving.push([k, num]);
					}
					surviving.sort((a, b) => a[1] - b[1]);
					if (surviving.length > 0)
						matchSelections[i] = Object.fromEntries(
							surviving.map(([k], idx) => [k, String(idx + 1)]),
						);
				}
				if (
					(rec.revealed && hs?.type === "parsons") ||
					(rec.revealed && hs?.type === "order")
				) {
					reorderRevealed[i] = true;
					placedByStep[i] = [
						...(hs as { solutionOrder: string[] }).solutionOrder,
					];
				}
				if (rec.revealed && hs?.type === "match") {
					matchRevealed[i] = true;
					matchSelections[i] = Object.fromEntries(
						hs.pairs.map((pr) => [pr.id, pr.right]),
					);
				}
				if (rec.revealed && hs?.type === "labelDiagram") {
					matchRevealed[i] = true;
					matchSelections[i] = Object.fromEntries(
						hs.visual.nodes.map((n) => [n.id, n.label]),
					);
				}
				if (rec.revealed && hs?.type === "diagramSpotbug") {
					matchRevealed[i] = true;
					matchSelections[i] = {
						flaw: hs.flaw.nodeId ?? hs.flaw.from + "->" + hs.flaw.to,
					};
				}
				if (rec.revealed && hs?.type === "stageOrder") {
					matchRevealed[i] = true;
					matchSelections[i] = Object.fromEntries(
						hs.solutionOrder.map((id, idx) => [id, String(idx + 1)]),
					);
				}
				if (hs?.type === "run") {
					// Drop invalid shapes; RunStep falls back to authored defaults.
					if (
						Array.isArray(rec.runArgv) &&
						rec.runArgv.length <= 8 &&
						rec.runArgv.every(
							(a) => typeof a === "string" && a.length <= 4096,
						)
					)
						runArgvByStep[i] = [...rec.runArgv];
					if (
						typeof rec.runStdin === "string" &&
						rec.runStdin.length <= 10 * 1024
					)
						runStdinByStep[i] = rec.runStdin;
				}
				if (
					rec.spotLine !== undefined &&
					hs?.type === "spotbug" &&
					isIntInRange(
						rec.spotLine,
						1,
						hs.code.split("\n").length + 1,
					)
				)
					spotLineByStep[i] = rec.spotLine;
				if (rec.revealed && hs?.type === "spotbug") {
					spotRevealed[i] = true;
					spotLineByStep[i] = hs.bugLine;
				}
				if (
					rec.recallChoice !== undefined &&
					hs?.type === "recall" &&
					hs.mode === "choice"
				) {
					const clean: Record<string, number> = {};
					for (const b of hs.blanks) {
						const v = rec.recallChoice[b.id];
						if (isIntInRange(v, 0, b.choices.length))
							clean[b.id] = v;
					}
					if (Object.keys(clean).length > 0)
						recallChoiceByStep[i] = clean;
				}
				if (
					rec.recallText !== undefined &&
					hs?.type === "recall" &&
					hs.mode === "text"
				) {
					const clean: Record<string, string> = {};
					for (const b of hs.blanks) {
						const v = rec.recallText[b.id];
						if (typeof v === "string") clean[b.id] = v;
					}
					if (Object.keys(clean).length > 0)
						recallTextByStep[i] = clean;
				}
				if (rec.revealed && hs?.type === "recall") {
					recallRevealed[i] = true;
					if (hs.mode === "choice")
						recallChoiceByStep[i] = Object.fromEntries(
							hs.blanks.map((b) => [b.id, b.answerIndex]),
						);
					else
						recallTextByStep[i] = Object.fromEntries(
							hs.blanks.map((b) => [b.id, b.model]),
						);
				}
				// L10: restore persisted per-step flags.
				if (rec.skipped) {
					if (hs?.type === "fill") fillSkipped[i] = true;
					else if (hs?.type === "edit") editSkipped[i] = true;
					else if (hs?.type === "parsons" || hs?.type === "order")
						reorderSkipped[i] = true;
					else if (hs?.type === "match") matchSkipped[i] = true;
					else if (hs?.type === "labelDiagram" || hs?.type === "diagramSpotbug" || hs?.type === "stageOrder") matchSkipped[i] = true;
					else if (hs?.type === "spotbug") spotSkipped[i] = true;
					else if (hs?.type === "recall") recallSkipped[i] = true;
					else if (
						hs?.type === "predict" ||
						hs?.type === "quiz" ||
						hs?.type === "trace"
					)
						choiceSkipped[i] = true;
				}
				if (rec.checked) {
					if (hs?.type === "fill") fillChecked[i] = true;
					else if (hs?.type === "parsons" || hs?.type === "order")
						reorderChecked[i] = true;
					else if (hs?.type === "match") matchChecked[i] = true;
					else if (hs?.type === "labelDiagram" || hs?.type === "diagramSpotbug" || hs?.type === "stageOrder") matchChecked[i] = true;
					else if (hs?.type === "spotbug") spotChecked[i] = true;
					else if (hs?.type === "recall") recallChecked[i] = true;
				}
				if (hs?.type === "edit") {
					if (rec.attested) editAttested[i] = true;
					if (rec.verified) editVerified[i] = true;
					if (rec.attestedText !== undefined)
						editAttestedText[i] = rec.attestedText;
					if (rec.verifiedText !== undefined)
						editVerifiedText[i] = rec.verifiedText;
				}
				// L7: restored first-attempt outcomes are history; re-picks cannot rewrite them.
				if (rec.examFirstAttempt !== undefined)
					examFirstAttempt[i] = rec.examFirstAttempt;
				if (
					typeof rec.examDeadlineEpochMs === "number" &&
					Number.isInteger(rec.examDeadlineEpochMs) &&
					rec.examDeadlineEpochMs > 0
				)
					restoredDeadline = rec.examDeadlineEpochMs;
			});
			if (fin) {
				// L4: a hydrated finish is history, not this visit's completion.
				// Navigation stays open (retake); finishing again stamps a fresh date.
				previouslyFinished = true;
				for (const i of fin.skipped) {
					const s = lesson.steps[i];
					if (
						s?.type === "predict" ||
						s?.type === "quiz" ||
						s?.type === "trace"
					)
						choiceSkipped[i] = true;
					else if (s?.type === "fill") fillSkipped[i] = true;
					else if (s?.type === "edit") editSkipped[i] = true;
					else if (s?.type === "parsons" || s?.type === "order")
						reorderSkipped[i] = true;
					else if (s?.type === "match" || s?.type === "labelDiagram" || s?.type === "diagramSpotbug" || s?.type === "stageOrder") matchSkipped[i] = true;
					else if (s?.type === "spotbug") spotSkipped[i] = true;
					else if (s?.type === "recall") recallSkipped[i] = true;
				}
				for (const i of fin.attested) editAttested[i] = true;
				for (const i of fin.verified) editVerified[i] = true;
			}
			// Step position: restore only for unfinished lessons. Finished
			// lessons keep their existing entry (step 1); exam deadline logic
			// below is untouched, so exam resume keeps its deadline. Review
			// links (?review=1) on finished lessons override the entry to the
			// recall or predict step instead (see the else-if below).
			if (!fin) {
				// Legacy number or current object; both restore the step, and
				// sub-stages restore only together with that step (clamped).
				const restoredObj =
					savedPosition !== null && typeof savedPosition === "object"
						? (savedPosition as {
								step?: unknown;
								focus?: unknown;
								diagram?: unknown;
								trace?: unknown;
							})
						: null;
				const restoredStep =
					typeof savedPosition === "number"
						? savedPosition
						: restoredObj?.step;
				if (
					typeof restoredStep === "number" &&
					Number.isInteger(restoredStep) &&
					restoredStep >= 0 &&
					restoredStep < lesson.steps.length
				) {
					index = restoredStep;
					if (restoredObj) {
						const clampSub = (
							v: unknown,
							max: number,
						): number | undefined =>
							typeof v === "number" && Number.isFinite(v)
								? Math.min(max, Math.max(0, Math.trunc(v)))
								: undefined;
						const stepAt = lesson.steps[restoredStep];
						if (stepAt?.type === "showCode") {
							const f = clampSub(
								restoredObj.focus,
								Math.max(0, stepAt.focus.length - 1),
							);
							if (f !== undefined) focusIndex = f;
						} else if (stepAt?.type === "diagram") {
							const d = clampSub(
								restoredObj.diagram,
								stepAt.visual.highlights.length,
							);
							if (d !== undefined) diagramStage = d;
						} else if (stepAt?.type === "trace") {
							const t = clampSub(
								restoredObj.trace,
								Math.max(0, stepAt.frames.length - 1),
							);
							if (t !== undefined) traceStage = t;
						}
					}
				}
			} else if (page.url.searchParams.get("review") === "1") {
				// Finished lesson reopened from the review queue: enter at the
				// recall (else predict) step, first sub-stage, ahead of any
				// saved position (which finished lessons ignore anyway). Exams
				// and probes get -1 from the helper, so their entry and the
				// exam gate/deadline below are untouched. This only sets the
				// display index: the finished record lives apart from the
				// position write, so nothing here erases a finish or unlock.
				const start = reviewStartIndex(lesson.steps, {
					finished: true,
					exam: examMode,
					probe: lesson.probe === true,
				});
				if (start >= 0) {
					index = start;
					focusIndex = 0;
					diagramStage = 0;
					traceStage = 0;
					reviewStartApplied = start;
				}
			}
			if (examMode) {
				const now = Date.now();
				const resume = examResume(
					restoredDeadline,
					now,
					examTimeLimitSeconds,
				);
				if (resume.action === "fresh") {
					// No restored deadline: gate stays up, clock not started.
					remainingSeconds = resume.remainingSeconds;
				} else if (resume.action === "resume") {
					examStarted = true;
					examDeadlineEpochMs = restoredDeadline;
					remainingSeconds = resume.remainingSeconds;
				} else {
					examStarted = true;
					// Expired while away: keep the past deadline and remaining 0;
					// the finally block runs the expiry auto-submit once hydrated.
					examDeadlineEpochMs = restoredDeadline;
					remainingSeconds = 0;
					expiredOnHydration = true;
				}
			}
		} catch {
			noteStorageFailure();
		} finally {
			hydrated = true;
			// No deadline is minted here: a fresh exam keeps examStarted false
			// and examDeadlineEpochMs null until Start sets both.
			if (examMode && expiredOnHydration) {
				// Same expiry path as the countdown hitting zero, run once:
				// first-attempts were restored above, no in-flight checks exist
				// at hydration, and submitExam guards against a second run.
				expiredOnHydration = false;
				remainingSeconds = 0;
				flushPersist(index);
				index = lesson.steps.length - 1;
				focusIndex = 0;
				diagramStage = 0;
				traceStage = 0;
				void submitExam();
			}
		}
	});
	let index = $state(0);
	let focusIndex = $state(0);
	let diagramStage = $state(0);
	let picked = $state<Record<number, number>>({});
	// Predict/quiz/trace reveal outcome (mirrors fillSkipped): persisted
	// via the answer record's skipped flag; attempts are NOT persisted.
	let choiceSkipped = $state<Record<number, boolean>>({});
	let failedAttemptsByStep = $state<Record<number, number>>({});
	let fillAnswers = $state<Record<number, Record<string, number>>>({});
	let fillChecked = $state<Record<number, boolean>>({});
	let fillSkipped = $state<Record<number, boolean>>({});
	let editSkipped = $state<Record<number, boolean>>({});
	let editVerified = $state<Record<number, boolean>>({});
	let editAttested = $state<Record<number, boolean>>({});
	let editText = $state<Record<number, string>>({});
	let editFilesByStep = $state<Record<number, Record<string, string>>>({});
	let editAttestedText = $state<Record<number, string>>({});
	let editVerifiedText = $state<Record<number, string>>({});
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
	let runArgvByStep = $state<Record<number, string[]>>({});
	let runStdinByStep = $state<Record<number, string>>({});
	let finished = $state(false);

	// Exam mode: timed lesson, deferred feedback, first-attempt scoring (AUTHORING.md section 12).
	// Normal lessons never take these paths: examMode is false and every branch below stays inert.
	const examMode = $derived(lesson.exam !== undefined);
	const examTimeLimitSeconds = $derived(
		lesson.exam ? lesson.exam.timeLimitMinutes * 60 : 0,
	);
	const examGradedIndexes = $derived(
		lesson.steps.flatMap((s, i) =>
			[
				"predict",
				"quiz",
				"fill",
				"edit",
				"parsons",
				"order",
				"match",
				"labelDiagram",
				"diagramSpotbug",
				"stageOrder",
				"trace",
				"spotbug",
				"recall",
			].includes(s.type)
				? [i]
				: [],
		),
	);
	let examFirstAttempt = $state<Record<number, boolean>>({});
	let examResult = $state<{
		percent: number;
		correct: number;
		total: number;
		passed: boolean;
		timeUsedSeconds: number;
	} | null>(null);
	let remainingSeconds = $derived(
		lesson.exam ? lesson.exam.timeLimitMinutes * 60 : 0,
	);
	let examMinuteAnnounced = $state(false);

	function formatClock(totalSeconds: number): string {
		const secs = Math.max(0, Math.floor(totalSeconds));
		return (
			String(Math.floor(secs / 60)).padStart(2, "0") +
			":" +
			String(secs % 60).padStart(2, "0")
		);
	}

	function placedForStep(stepIndex: number): string[] {
		const s = lesson.steps[stepIndex];
		if (!s || (s.type !== "parsons" && s.type !== "order")) return [];
		const stored = placedByStep[stepIndex];
		if (stored !== undefined) return stored;
		return s.type === "order" ? s.items.map((it) => it.id) : [];
	}

	function fillStepFullyCorrect(stepIndex: number): boolean {
		const s = lesson.steps[stepIndex];
		if (!s || s.type !== "fill") return false;
		const answers = fillAnswers[stepIndex] ?? {};
		return s.blanks.every((b) => answers[b.id] === b.answerIndex);
	}

	function matchStepFullyCorrect(stepIndex: number): boolean {
		const s = lesson.steps[stepIndex];
		if (!s || s.type !== "match") return false;
		const selections = matchSelections[stepIndex] ?? {};
		return s.pairs.every((pr) => selections[pr.id] === pr.right);
	}

	function labelStepFullyCorrect(stepIndex: number): boolean {
		const s = lesson.steps[stepIndex];
		if (!s || s.type !== "labelDiagram") return false;
		return s.visual.nodes.every((n) => matchSelections[stepIndex]?.[n.id] === n.label);
	}

	function diagramSpotbugFullyCorrect(stepIndex: number): boolean {
		const s = lesson.steps[stepIndex];
		if (!s || s.type !== "diagramSpotbug") return false;
		return (
			matchSelections[stepIndex]?.["flaw"] ===
			(s.flaw.nodeId ?? s.flaw.from + "->" + s.flaw.to)
		);
	}

	function stageOrderFullyCorrect(stepIndex: number): boolean {
		const s = lesson.steps[stepIndex];
		if (!s || s.type !== "stageOrder") return false;
		return s.solutionOrder.every(
			(id, idx) => matchSelections[stepIndex]?.[id] === String(idx + 1),
		);
	}

	// Correctness of the current in-session answer for a graded step.
	// Used as the fallback when no first attempt was recorded (timer expiry, restored picks).
	function stepCurrentlyCorrect(stepIndex: number): boolean {
		const s = lesson.steps[stepIndex];
		if (!s) return false;
		if (s.type === "predict" || s.type === "quiz" || s.type === "trace")
			return picked[stepIndex] === s.answerIndex;
		if (s.type === "fill") return fillStepFullyCorrect(stepIndex);
		if (s.type === "edit") return Boolean(editVerified[stepIndex]);
		if (s.type === "parsons")
			return placedMatches(placedForStep(stepIndex), [
				s.solutionOrder,
				...(s.acceptOrders ?? []),
			]);
		if (s.type === "order")
			return placedMatches(placedForStep(stepIndex), [s.solutionOrder]);
		if (s.type === "match") return matchStepFullyCorrect(stepIndex);
		if (s.type === "labelDiagram") return labelStepFullyCorrect(stepIndex);
		if (s.type === "diagramSpotbug") return diagramSpotbugFullyCorrect(stepIndex);
		if (s.type === "stageOrder") return stageOrderFullyCorrect(stepIndex);
		if (s.type === "spotbug")
			return spotLineByStep[stepIndex] === s.bugLine;
		if (s.type === "recall") return recallStepAllCorrect(stepIndex);
		return false;
	}

	// L6: in-flight edit checks are tracked so submit can await them.
	const pendingExamChecks = new Map<
		number,
		{ promise: Promise<void>; resolve: () => void }
	>();
	let examSubmitting = false;
	function beginExamCheck(stepIndex: number): void {
		if (!examMode || examResult) return;
		if (pendingExamChecks.has(stepIndex)) return;
		let resolveFn: () => void = () => {};
		const promise = new Promise<void>((resolve) => {
			resolveFn = resolve;
		});
		pendingExamChecks.set(stepIndex, { promise, resolve: resolveFn });
	}
	function settleExamCheck(stepIndex: number, passed: boolean): void {
		recordExamAttempt(stepIndex, passed);
		// Non-exam edit checks feed Player's show-answer gate counter
		// (recordFailedAttempt is a no-op in exam mode).
		if (!passed) recordFailedAttempt(stepIndex);
		flushPersist(stepIndex);
		const pending = pendingExamChecks.get(stepIndex);
		if (pending) {
			pendingExamChecks.delete(stepIndex);
			pending.resolve();
		}
	}

	// Show-answer friction gate counter: session-only failed attempts per
	// step. Never incremented in exam mode; a reload resets the gate
	// (only the revealed/skipped outcome itself persists).
	function recordFailedAttempt(stepIndex: number): void {
		if (examMode) return;
		failedAttemptsByStep[stepIndex] =
			(failedAttemptsByStep[stepIndex] ?? 0) + 1;
	}

	function recordExamAttempt(stepIndex: number, correct: boolean): void {
		if (!examMode || examResult) return;
		if (examFirstAttempt[stepIndex] !== undefined) return;
		examFirstAttempt[stepIndex] = correct;
	}

	function isExamStepCorrect(stepIndex: number): boolean {
		const first = examFirstAttempt[stepIndex];
		// L7 fallback: a restored pick with no first-attempt record grades the
		// current answer as already-submitted (it was answered in a prior visit).
		return first !== undefined ? first : stepCurrentlyCorrect(stepIndex);
	}

	async function submitExam(): Promise<void> {
		if (!examMode || examResult || !lesson.exam || examSubmitting) return;
		examSubmitting = true;
		try {
			// L6: await in-flight checks recorded at press time before grading.
			// Checks settling after grading (examResult set) are ignored for scoring.
			if (pendingExamChecks.size > 0) {
				// Bounded wait: a hung check must not block submit forever. On timeout
				// the still-pending checks are dropped without recording an attempt, so
				// those steps grade as unanswered via the current-answer fallback.
				await Promise.race([
					Promise.allSettled(
						[...pendingExamChecks.values()].map((c) => c.promise),
					),
					new Promise<void>((resolve) => setTimeout(resolve, 30_000)),
				]);
				for (const [pendingIndex, pending] of [
					...pendingExamChecks.entries(),
				]) {
					pendingExamChecks.delete(pendingIndex);
					pending.resolve();
				}
			}
			if (examResult) return;
			const gradedTotal = examGradedIndexes.length;
			const correct = examGradedIndexes.filter((i) =>
				isExamStepCorrect(i),
			).length;
			const percent =
				gradedTotal > 0 ? Math.round((correct / gradedTotal) * 100) : 0;
			const passed = percent >= lesson.exam.passPercent;
			examResult = {
				percent,
				correct,
				total: gradedTotal,
				passed,
				timeUsedSeconds: Math.max(
					0,
					examTimeLimitSeconds - remainingSeconds,
				),
			};
			if (passed) await finishLesson();
		} finally {
			examSubmitting = false;
		}
	}

	function startExam(): void {
		examStarted = true;
		examDeadlineEpochMs = Date.now() + examTimeLimitSeconds * 1000;
		remainingSeconds = examTimeLimitSeconds;
		examMinuteAnnounced = false;
		flushPersist(index);
		void tick().then(() => {
			if (!stepEl) return;
			stepEl.focus({ preventScroll: true });
			stepEl.scrollIntoView({ block: "start", behavior: "instant" });
		});
	}

	function retryExam(): void {
		if (saveTimer) {
			clearTimeout(saveTimer);
			saveTimer = undefined;
		}
		examResult = null;
		finished = false;
		examSubmitting = false;
		for (const pending of pendingExamChecks.values()) pending.resolve();
		pendingExamChecks.clear();
		examStarted = false;
		examDeadlineEpochMs = null;
		examFirstAttempt = {};
		picked = {};
		choiceSkipped = {};
		failedAttemptsByStep = {};
		fillAnswers = {};
		fillChecked = {};
		fillSkipped = {};
		editSkipped = {};
		editVerified = {};
		editAttested = {};
		editAttestedText = {};
		editVerifiedText = {};
		editText = {};
		editFilesByStep = {};
		runArgvByStep = {};
		runStdinByStep = {};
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
		examMinuteAnnounced = false;
		remainingSeconds = examTimeLimitSeconds;
		if (recordProgress) {
			// Persist the cleared retry: rewrite each stored answer record for
			// this lesson as a cleared record. Omitting examDeadlineEpochMs and
			// examFirstAttempt (and the cleared answers) means a reload starts
			// the exam fresh instead of resurrecting the old deadline/attempts;
			// the next real attempt writes the new deadline again.
			void (async () => {
				for (let i = 0; i < lesson.steps.length; i++) {
					const existing = await getAnswerRecord(
						answerKey(fullLessonKey, i),
					);
					if (!existing) continue;
					await putAnswerRecord({
						id: existing.id,
						updatedAt: new Date().toISOString(),
					});
				}
			})().catch(() => noteStorageFailure());
		}
	}

	$effect(() => {
		if (!examMode || examResult || finished || !examStarted) return;
		const id = setInterval(() => {
			if (examResult) return;
			if (examDeadlineEpochMs !== null) {
				remainingSeconds = Math.max(
					0,
					Math.ceil((examDeadlineEpochMs - Date.now()) / 1000),
				);
			} else {
				remainingSeconds = Math.max(0, remainingSeconds - 1);
			}
			if (remainingSeconds <= 60 && remainingSeconds > 0)
				examMinuteAnnounced = true;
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
	// Code-setup hint readiness: a verified companion counts as ready, then
	// the app-server runner status for the current step's language. While
	// the check is still running this stays null and the hint stays hidden;
	// a failed status check means the app server cannot run code here, so
	// it counts as not ready rather than unknown forever.
	const runner = runnerStatus();
	const setupRunnerReady = $derived.by((): boolean | null => {
		if (companionStatus.kind === "ok") return true;
		const current = lesson.steps[index];
		if (!current || (current.type !== "run" && current.type !== "edit"))
			return null;
		if (runner.current?.kind === "local")
			return runnerReadyForLanguage(runner.current.profiles, current.lang);
		if (runner.current?.kind === "loopback-only") return false;
		if (runner.error) return false;
		return null;
	});
	const step = $derived(lesson.steps[index]);
	const total = $derived(lesson.steps.length);
	const aiContext = $derived(step ? extractStepContext(step) : "");
	const aiFallbackLang = $derived(
		step && "lang" in step && step.lang ? step.lang : trackId,
	);
	const isLast = $derived(index >= total - 1);

	const fillAllAnswered = $derived.by(() => {
		if (!step || step.type !== "fill") return false;
		const answers = fillAnswers[index] ?? {};
		return step.blanks.every((b) => answers[b.id] !== undefined);
	});
	const matchAllCorrect = $derived.by(() => {
		if (
			!step ||
			(step.type !== "match" && step.type !== "labelDiagram" && step.type !== "diagramSpotbug" && step.type !== "stageOrder")
		)
			return false;
		const selections = matchSelections[index] ?? {};
		if (step.type === "diagramSpotbug")
			return selections["flaw"] === (step.flaw.nodeId ?? step.flaw.from + "->" + step.flaw.to);
		if (step.type === "stageOrder")
			return step.solutionOrder.every((id, idx) => selections[id] === String(idx + 1));
		if (step.type === "labelDiagram")
			return step.visual.nodes.every((n) => selections[n.id] === n.label);
		return step.pairs.every((pr) => selections[pr.id] === pr.right);
	});

	function placedMatches(placed: string[], orders: string[][]): boolean {
		return orders.some(
			(ord) =>
				ord.length === placed.length &&
				ord.every((id, i) => placed[i] === id),
		);
	}
	function effectivePlaced(): string[] {
		if (!step || (step.type !== "parsons" && step.type !== "order"))
			return [];
		const stored = placedByStep[index];
		if (stored !== undefined) return stored;
		return step.type === "order" ? step.items.map((it) => it.id) : [];
	}

	function recallStepAllCorrect(stepIndex: number): boolean {
		const s = lesson.steps[stepIndex];
		if (!s || s.type !== "recall") return false;
		if (s.mode === "choice") {
			const answers = recallChoiceByStep[stepIndex] ?? {};
			return s.blanks.every((b) => answers[b.id] === b.answerIndex);
		}
		return s.blanks.every((b) => {
			const norm = normalizeRecallAnswer(
				recallTextByStep[stepIndex]?.[b.id] ?? "",
				s.normalize,
			);
			return (
				norm !== "" &&
				b.accepted.some(
					(a) => normalizeRecallAnswer(a, s.normalize) === norm,
				)
			);
		});
	}

	const fillAllCorrect = $derived.by(() => {
		if (!step || step.type !== "fill") return false;
		const answers = fillAnswers[index] ?? {};
		return step.blanks.every((b) => answers[b.id] === b.answerIndex);
	});

	const canNext = $derived.by(() => {
		if (finished) return false;
		if (!step) return false;
		if (examMode) {
			if (
				step.type === "predict" ||
				step.type === "quiz" ||
				step.type === "trace"
			)
				return picked[index] !== undefined;
			if (step.type === "fill") return Boolean(fillChecked[index]);
			if (step.type === "edit")
				return (
					examFirstAttempt[index] !== undefined ||
					Boolean(editVerified[index])
				);
			if (step.type === "parsons" || step.type === "order")
				return Boolean(reorderChecked[index]);
			if (
				step.type === "match" ||
				step.type === "labelDiagram" ||
				step.type === "diagramSpotbug" ||
				step.type === "stageOrder"
			)
				return Boolean(matchChecked[index]);
			if (step.type === "spotbug") return Boolean(spotChecked[index]);
			if (step.type === "recall") return Boolean(recallChecked[index]);
			if (step.type === "recap") return false;
			return true;
		}
		if (
			step.type === "predict" ||
			step.type === "quiz" ||
			step.type === "trace"
		)
			// A wrong pick must not unlock Next: only a correct answer, or an
			// explicit skip/reveal, moves on. Exam mode above stays pick-only
			// because feedback is withheld there.
			return Boolean(choiceSkipped[index]) || stepCurrentlyCorrect(index);
		if (step.type === "spotbug")
			return (
				Boolean(spotSkipped[index]) ||
				Boolean(spotRevealed[index]) ||
				(Boolean(spotChecked[index]) &&
					spotLineByStep[index] === step.bugLine)
			);
		if (step.type === "recall")
			return (
				Boolean(recallSkipped[index]) ||
				Boolean(recallRevealed[index]) ||
				(Boolean(recallChecked[index]) && recallStepAllCorrect(index))
			);
		if (step.type === "fill")
			return (
				Boolean(fillSkipped[index]) ||
				(Boolean(fillChecked[index]) && fillAllCorrect)
			);
		if (step.type === "edit")
			return (
				Boolean(editSkipped[index]) ||
				Boolean(editVerified[index]) ||
				Boolean(editAttested[index])
			);
		if (step.type === "parsons")
			return (
				Boolean(reorderSkipped[index]) ||
				Boolean(reorderRevealed[index]) ||
				(Boolean(reorderChecked[index]) &&
					placedMatches(effectivePlaced(), [
						step.solutionOrder,
						...(step.acceptOrders ?? []),
					]))
			);
		if (step.type === "order")
			return (
				Boolean(reorderSkipped[index]) ||
				Boolean(reorderRevealed[index]) ||
				(Boolean(reorderChecked[index]) &&
					placedMatches(effectivePlaced(), [step.solutionOrder]))
			);
		if (
			step.type === "match" ||
			step.type === "labelDiagram" ||
			step.type === "diagramSpotbug" ||
			step.type === "stageOrder"
		)
			return (
				Boolean(matchSkipped[index]) ||
				Boolean(matchRevealed[index]) ||
				(Boolean(matchChecked[index]) && matchAllCorrect)
			);
		if (step.type === "recap") return false;
		return true;
	});

	// Friction gate for the current step: 2+ failed attempts, never in
	// exam mode, never once correct or already skipped/revealed.
	const showAnswerGateVisible = $derived.by(() => {
		if (!step || examMode) return false;
		const t = step.type;
		if (
			![
				"predict",
				"quiz",
				"trace",
				"fill",
				"edit",
				"parsons",
				"order",
				"match",
				"labelDiagram",
				"diagramSpotbug",
				"stageOrder",
				"spotbug",
				"recall",
			].includes(t)
		)
			return false;
		const alreadyDone =
			t === "predict" || t === "quiz" || t === "trace"
				? Boolean(choiceSkipped[index])
				: t === "fill"
					? Boolean(fillSkipped[index])
					: t === "parsons" || t === "order"
						? Boolean(
								reorderSkipped[index] || reorderRevealed[index],
							)
						: t === "match" || t === "labelDiagram" || t === "diagramSpotbug" || t === "stageOrder"
							? Boolean(
									matchSkipped[index] || matchRevealed[index],
								)
							: t === "spotbug"
								? Boolean(
										spotSkipped[index] ||
											spotRevealed[index],
									)
								: t === "edit"
									? Boolean(
											editSkipped[index] ||
												editVerified[index] ||
												editAttested[index],
										)
									: Boolean(
											recallSkipped[index] ||
												recallRevealed[index],
										);
		return (
			canShowAnswer({
				attempts: failedAttemptsByStep[index] ?? 0,
				examMode,
				alreadyCorrect: stepCurrentlyCorrect(index),
			}) && !alreadyDone
		);
	});

	const traceMaxStage = $derived(
		step && step.type === "trace" ? Math.max(0, step.frames.length - 1) : 0,
	);
	// At/past the question frame, advancing is blocked until the pick is
	// correct (or skipped). A wrong pick must not slip past the frame: the
	// choices only render at the question frame, so advancing would strand
	// the learner on later frames with the footer telling them to try
	// another answer they can no longer reach. Exam mode stays pick-only
	// (feedback is withheld there, and any pick records the attempt).
	const traceBlockedAtQuestion = $derived(
		step?.type === "trace" &&
			traceStage >= step.questionFrame &&
			!choiceSkipped[index] &&
			(examMode
				? picked[index] === undefined
				: !stepCurrentlyCorrect(index)),
	);
	const diagramMaxStage = $derived(
		step && step.type === "diagram" ? step.visual.highlights.length : 0,
	);
	const showCodeMax = $derived(
		step && step.type === "showCode"
			? Math.max(0, step.focus.length - 1)
			: 0,
	);

	const isSubStageStep = $derived(
		step?.type === "showCode" ||
			step?.type === "diagram" ||
			step?.type === "trace",
	);
	const subStage = $derived.by(() => {
		if (step?.type === "showCode") return focusIndex;
		if (step?.type === "diagram") return diagramStage;
		if (step?.type === "trace") return traceStage;
		return 0;
	});
	const subMax = $derived.by(() => {
		if (step?.type === "showCode") return showCodeMax;
		if (step?.type === "diagram") return diagramMaxStage;
		if (step?.type === "trace") return traceMaxStage;
		return 0;
	});
	const progressPercent = $derived.by(() => {
		if (finished) return 100;
		if (total <= 0) return 0;
		const fraction = isSubStageStep
			? (index + (subStage + 1) / (subMax + 1)) / total
			: (index + 1) / total;
		return Math.min(100, Math.max(0, fraction * 100));
	});
	const counterText = $derived.by(() => {
		if (finished) return "Finished";
		const base = "Step " + (index + 1) + " of " + total;
		if (isSubStageStep && subMax + 1 > 1)
			return (
				base + " \u00b7 part " + (subStage + 1) + " of " + (subMax + 1)
			);
		return base;
	});
	const shortCounterText = $derived.by(() => {
		if (finished) return "Finished";
		const base = index + 1 + "/" + total;
		if (isSubStageStep && subMax + 1 > 1)
			return base + " \u00b7 " + (subStage + 1) + "/" + (subMax + 1);
		return base;
	});
	const breadcrumbTrack = $derived(
		trackTitle && trackTitle.trim() ? trackTitle : trackId,
	);
	const breadcrumbText = $derived(
		moduleTitle
			? breadcrumbTrack + " \u00b7 " + moduleTitle
			: breadcrumbTrack,
	);

	// Persist step position for unfinished lessons; finishLesson overwrites
	// it with 0, and finished lessons are not written here.
	$effect(() => {
		// Reading every sub-stage here makes focus/diagram/trace changes
		// persist too, not just step changes.
		const current = {
			step: index,
			focus: focusIndex,
			diagram: diagramStage,
			trace: traceStage,
		};
		if (!recordProgress || !hydrated || finished) return;
		void putSettingValue(positionKey(fullLessonKey), current).catch(() =>
			noteStorageFailure(),
		);
	});

	let stepEl: HTMLDivElement | undefined;
	let lastFocusedIndex = -1;
	$effect(() => {
		const current = index;
		const previous = lastFocusedIndex;
		lastFocusedIndex = current;
		// A fresh page load already starts at the top; only a remount or a step
		// change can carry a stale offset. Global CSS makes scrolling smooth,
		// so both paths ask for an instant jump.
		void tick().then(() => {
			if (!stepEl) return;
			if (previous === -1 && window.scrollY === 0) return;
			if (previous !== -1) stepEl.focus({ preventScroll: true });
			stepEl.scrollIntoView({ block: "start", behavior: "instant" });
		});
	});

	function advance() {
		if (recordProgress && !hydrated) return;
		if (examResult) return;
		if (examMode && !examStarted) return;
		// Single bounded increment owner: index never passes the last step.
		if (index > total - 1) index = Math.max(0, total - 1);
		if (finished || !step) return;
		if (step.type === "trace" && traceStage < traceMaxStage) {
			// L8: advancing past the question frame needs a correct (or
			// skipped) pick; see traceBlockedAtQuestion.
			if (traceBlockedAtQuestion) return;
			traceStage++;
			return;
		}
		if (!canNext) return;
		if (step.type === "showCode" && focusIndex < showCodeMax) {
			focusIndex++;
			return;
		}
		if (step.type === "diagram" && diagramStage < diagramMaxStage) {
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
		if (recordProgress && !hydrated) return;
		if (examResult) return;
		if (finished) return;
		if (step?.type === "showCode" && focusIndex > 0) {
			focusIndex--;
			return;
		}
		if (step?.type === "diagram" && diagramStage > 0) {
			diagramStage--;
			return;
		}
		if (step?.type === "trace" && traceStage > 0) {
			traceStage--;
			return;
		}
		if (index > 0) {
			flushPersist(index);
			const targetIndex = index - 1;
			const target = lesson.steps[targetIndex];
			// Backward crossing lands on the target step's last valid sub-stage
			// (mirrors forward traversal); maxima use the same definitions as
			// showCodeMax/diagramMaxStage/traceMaxStage above, but for the target
			// step, since those deriveds still describe the current step here.
			const landing = lastSubStageFor(
				target?.type,
				{
					showCodeMax:
						target?.type === "showCode"
							? Math.max(0, target.focus.length - 1)
							: 0,
					diagramMaxStage:
						target?.type === "diagram"
							? target.visual.highlights.length
							: 0,
					traceMaxStage:
						target?.type === "trace"
							? Math.max(0, target.frames.length - 1)
							: 0,
					questionFrame:
						target?.type === "trace" ? target.questionFrame : 0,
				},
				picked[targetIndex] !== undefined ||
					Boolean(choiceSkipped[targetIndex]),
			);
			index = targetIndex;
			focusIndex = landing.focus;
			diagramStage = landing.diagram;
			traceStage = landing.trace;
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target as HTMLElement | null;
		if (target) {
			const tag = target.tagName;
			if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT")
				return;
			if (target.isContentEditable) return;
			if (target.closest('button, [role="radio"], a')) return;
		}
		if (event.key === "Enter") {
			event.preventDefault();
			const primary = stepEl?.querySelector<HTMLElement>(
				"[data-primary-action]",
			);
			if (primary) {
				primary.click();
				return;
			}
			advance();
		} else if (event.key === "ArrowRight") {
			event.preventDefault();
			advance();
		} else if (event.key === "ArrowLeft") {
			event.preventDefault();
			back();
		}
	}

	function setFillAnswer(
		stepIndex: number,
		blankId: string,
		choiceIndex: number,
	) {
		if (!fillAnswers[stepIndex]) fillAnswers[stepIndex] = {};
		fillAnswers[stepIndex][blankId] = choiceIndex;
		schedulePersist(stepIndex);
	}
	function editSingleValue(s: Lesson["steps"][number], i: number): string {
		return s.type === "edit" && "starter" in s
			? (editText[i] ?? s.starter)
			: "";
	}
	function editFilesValue(
		s: Lesson["steps"][number],
		i: number,
	): Record<string, string> | undefined {
		return s.type === "edit" && "starterFiles" in s
			? { ...s.starterFiles, ...(editFilesByStep[i] ?? {}) }
			: undefined;
	}
	function editVerifiedSnapshot(
		s: Lesson["steps"][number],
		i: number,
	): string {
		return s.type === "edit" && "starterFiles" in s
			? JSON.stringify({
					...s.starterFiles,
					...(editFilesByStep[i] ?? {}),
				})
			: editSingleValue(s, i);
	}
	function setEditFiles(stepIndex: number, path: string, text: string) {
		const starter = lesson.steps[stepIndex];
		const starterFiles =
			starter?.type === "edit" && "starterFiles" in starter
				? starter.starterFiles
				: {};
		// Effective base: starter merged with hydrated/in-session state. When
		// state is absent for this path, compare against the starter text so a
		// hydrated verified record cannot survive a first change.
		const baseFiles = {
			...starterFiles,
			...(editFilesByStep[stepIndex] ?? {}),
		};
		const prev = baseFiles[path];
		editFilesByStep[stepIndex] = { ...baseFiles, [path]: text };
		if (prev !== undefined && prev !== text) {
			editVerified[stepIndex] = false;
			editAttested[stepIndex] = false;
		}
		schedulePersist(stepIndex);
	}
	function setEditText(stepIndex: number, text: string) {
		const stepAt = lesson.steps[stepIndex];
		const starterText =
			stepAt?.type === "edit" && "starter" in stepAt
				? stepAt.starter
				: undefined;
		// Effective base when no editor state yet: the starter string, so a
		// hydrated verified record cannot survive a first change.
		const prev = editText[stepIndex] ?? starterText;
		editText[stepIndex] = text;
		// L5: verified/attested are tied to the checked text snapshot
		// (editVerifiedText, set on verify). Any editor change clears both.
		if (prev !== undefined && prev !== text) {
			editVerified[stepIndex] = false;
			editAttested[stepIndex] = false;
		}
		schedulePersist(stepIndex);
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<section
	class="mx-auto flex w-full min-h-screen max-w-4xl min-w-0 flex-col overflow-x-clip px-4 pb-6"
	style="--player-footer-h: {footerHeight}px"
	aria-label="Lesson player"
>
	{#if !embedded}
		<header
			class="sticky top-14.25 z-20 border-b border-neutral-200 dark:border-pine-800 bg-white/95 dark:bg-pine-900/95 px-4 py-3 backdrop-blur"
		>
			<div class="flex items-center gap-3">
				<a
					href={moduleHref}
					aria-label="Exit lesson"
					class="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
				>
					<ArrowLeftIcon class="size-4 shrink-0" aria-hidden="true" /><span>Exit</span>
				</a>
				<div class="min-w-0 flex-1">
					<h1
						class="flex flex-wrap items-center gap-2 text-base font-semibold sm:text-lg"
					>
						<span class="truncate">{lesson.title}</span>
						{#if lesson.probe}
							<span
								class="rounded-full bg-amber-300 px-2 py-0.5 text-xs font-bold tracking-wide text-amber-950 uppercase"
							>
								Test out
							</span>{/if}{#if lesson.exam}<span
								class="rounded-full bg-red-700 px-2 py-0.5 text-xs font-bold tracking-wide text-white uppercase"
							>
								Exam
							</span>
						{/if}
					</h1>
					<p
						class="truncate text-xs text-neutral-600 dark:text-neutral-400"
					>
						{breadcrumbText}<span class="hidden sm:inline">
							· about {lesson.minutes} minutes
						</span>
					</p>
				</div>
				<div class="flex shrink-0 items-center gap-2">
					{#if examMode}
						<p
							class="shrink-0 text-sm font-semibold tabular-nums {remainingSeconds <=
							60
								? 'text-red-700 dark:text-red-300'
								: 'text-neutral-800 dark:text-neutral-100'}"
							aria-hidden="true"
						>
							{formatClock(remainingSeconds)}
						</p>
						<span aria-live="polite" class="sr-only">
							{examResult
								? examResult.passed
									? "Exam passed. Score " +
										examResult.percent +
										" percent."
									: "Exam not passed. Score " +
										examResult.percent +
										" percent."
								: examMinuteAnnounced && remainingSeconds > 0
									? "One minute remaining."
									: ""}
						</span>
					{/if}
					<p
						class="text-xs whitespace-nowrap text-neutral-600 dark:text-neutral-400 sm:text-sm"
					>
						<span class="sm:hidden">{shortCounterText}</span><span
							class="hidden sm:inline"
						>
							{counterText}
						</span>
					</p>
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
				<div
					class="h-1.5 rounded bg-primary transition-all motion-reduce:transition-none"
					style="width: {progressPercent}%"
				></div>
			</div>
			{#if reviewStartText}
				<p
					aria-live="polite"
					class="mt-2 text-xs text-neutral-600 dark:text-neutral-400"
				>
					{reviewStartText}
				</p>
			{/if}
		</header>
	{/if}

	{#if storageFailed}
		<p
			role="alert"
			class="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
		>
			Progress is not saving in this browser. Your answers this visit will
			be lost when the page reloads.
		</p>
	{/if}

	<div
		bind:this={stepEl}
		tabindex="-1"
		class="mt-6 min-h-80 min-w-0 flex-1 scroll-mt-40 rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-4 shadow-sm outline-none sm:p-5"
	>
		{#if recordProgress && !hydrated}
			<p class="text-sm text-neutral-600 dark:text-neutral-400">
				Loading your progress…
			</p>
		{:else if finished && !examMode}
			<h2 class="text-lg font-semibold">
				{lesson.probe ? "Concept tested out" : "Lesson complete"}
			</h2>
			<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
				{#if nextLesson}Next lesson: {nextLesson.title}.{:else if nextConcept}Next
					concept: {nextConcept.title}.{:else if lesson.probe}You have
					tested out of this concept.{:else}You have finished this
					lesson.{/if}
			</p>
			<a
				href={nextLesson?.href ??
					nextConcept?.href ??
					(moduleHref !== "/" ? moduleHref : "/" + trackId)}
				class="mt-4 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 py-2 font-medium text-primary-foreground hover:bg-primary/80 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
			>
				{#if nextLesson}Next lesson: {nextLesson.title}{:else if nextConcept}Next
					concept: {nextConcept.title}{:else if moduleHref !== "/"}Back to
					module{:else}Back to track{/if}
			</a>
			{#if !nextLesson}
				<p class="mt-2">
					<a href="/setup/build" class="inline-flex min-h-11 items-center font-medium text-emerald-800 underline decoration-emerald-700/40 underline-offset-4 hover-link focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-emerald-300">Add the next lesson with AI</a>
				</p>
			{/if}
		{:else if examMode && !examStarted && !examResult}
			<p
				class="text-xs font-semibold tracking-wide text-neutral-600 dark:text-neutral-400 uppercase"
			>
				Exam
			</p>
			<h2 class="mt-1 text-lg font-semibold">{lesson.title}</h2>
			<p class="mt-2 text-sm text-neutral-700 dark:text-neutral-300">
				{lesson.exam?.timeLimitMinutes} minutes. The clock starts when you
				press Start.
			</p>
			<p class="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
				Pass mark: {lesson.exam?.passPercent}%.
			</p>
			<p class="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
				{examGradedIndexes.length} graded steps.
			</p>
			<Button
				type="button"
				variant="default"
				onclick={startExam}
				class="mt-4 min-h-12 rounded-lg px-5 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
			>
				Start exam
			</Button>
		{:else if step}
			{#if previouslyFinished && !finished}
				<p
					class="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
				>
					Previously finished. You can retake this lesson; finishing
					again updates your finish date.
				</p>
			{/if}
			<SetupHint
				stepType={step.type}
				{examMode}
				probe={lesson.probe ?? false}
				companionToken={getCompanionToken()}
				runnerReady={setupRunnerReady}
			/>
			{#key index}
				{#if step.type === "say"}
					<SayStep {step} />
				{:else if step.type === "showCode"}
					<ShowCodeStep
						{step}
						{focusIndex}
						storageKey={"stepwise:tryit:" +
							trackId +
							":" +
							lesson.id +
							":" +
							index}
						aiStorageKey={"ai:" +
							trackId +
							":" +
							lesson.id +
							":" +
							index}
						trackTitle={breadcrumbTrack}
						lessonTitle={lesson.title}
						{examMode}
					/>
				{:else if step.type === "predict"}
					<PredictStep
						{examMode}
						{step}
						sources={lesson.sources}
						picked={picked[index]}
						skipped={Boolean(choiceSkipped[index])}
						showAnswerAvailable={showAnswerGateVisible}
						onShowAnswer={() => {
							choiceSkipped[index] = true;
							flushPersist(index);
						}}
						name={"predict-" + index}
						onPick={(ci) => {
							picked[index] = ci;
							const correctNow = stepCurrentlyCorrect(index);
							recordExamAttempt(index, correctNow);
							if (!correctNow) recordFailedAttempt(index);
							schedulePersist(index);
						}}
					/>
				{:else if step.type === "quiz"}
					<QuizStep
						{examMode}
						{step}
						sources={lesson.sources}
						picked={picked[index]}
						skipped={Boolean(choiceSkipped[index])}
						showAnswerAvailable={showAnswerGateVisible}
						onShowAnswer={() => {
							choiceSkipped[index] = true;
							flushPersist(index);
						}}
						name={"quiz-" + index}
						onPick={(ci) => {
							picked[index] = ci;
							const correctNow = stepCurrentlyCorrect(index);
							recordExamAttempt(index, correctNow);
							if (!correctNow) recordFailedAttempt(index);
							schedulePersist(index);
						}}
					/>
				{:else if step.type === "fill"}
					<FillStep
						{examMode}
						lang={trackId}
						aiStorageKey={"ai:" +
							trackId +
							":" +
							lesson.id +
							":" +
							index}
						trackTitle={breadcrumbTrack}
						lessonTitle={lesson.title}
						sources={lesson.sources}
						{step}
						answers={fillAnswers[index] ?? {}}
						checked={Boolean(fillChecked[index])}
						skipped={Boolean(fillSkipped[index])}
						showAnswerAvailable={showAnswerGateVisible}
						onAnswer={(blankId, ci) =>
							setFillAnswer(index, blankId, ci)}
						onCheck={() => {
							fillChecked[index] = true;
							const correctNow = stepCurrentlyCorrect(index);
							recordExamAttempt(index, correctNow);
							if (!correctNow) recordFailedAttempt(index);
							flushPersist(index);
						}}
						onSkip={() => {
							fillSkipped[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === "edit"}
					<EditStep
						{examMode}
						showAnswerAvailable={showAnswerGateVisible}
						onCheckPress={() => beginExamCheck(index)}
						onCheckAttempt={(passed) =>
							settleExamCheck(index, passed)}
						{step}
						value={editSingleValue(step, index)}
						valueFiles={editFilesValue(step, index)}
						onFilesText={(path, text) =>
							setEditFiles(index, path, text)}
						skipped={Boolean(editSkipped[index])}
						verified={Boolean(editVerified[index])}
						attested={Boolean(editAttested[index])}
						attestedText={editAttestedText[index] ?? ""}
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
							editVerifiedText[index] = editVerifiedSnapshot(
								step,
								index,
							);
							flushPersist(index);
						}}
						onAttested={(pasteText) => {
							editAttested[index] = true;
							editAttestedText[index] = pasteText;
							flushPersist(index);
						}}
					/>
				{:else if step.type === "run"}
					<RunStep
						{step}
						sources={lesson.sources}
						initialArgv={runArgvByStep[index]}
						initialStdin={runStdinByStep[index]}
						aiStorageKey={"ai:" +
							trackId +
							":" +
							lesson.id +
							":" +
							index}
						trackTitle={breadcrumbTrack}
						lessonTitle={lesson.title}
						{examMode}
						onArgvChange={(argv) => {
							runArgvByStep[index] = argv;
							schedulePersist(index);
						}}
						onStdinChange={(stdin) => {
							runStdinByStep[index] = stdin;
							schedulePersist(index);
						}}
					/>
				{:else if step.type === "diagram"}
					<DiagramStep
						{step}
						stage={diagramStage}
						onStage={(s) => {
							diagramStage = s;
						}}
					/>
				{:else if step.type === "parsons"}
					<ParsonsStep
						{examMode}
						{step}
						placed={placedByStep[index] ?? []}
						showAnswerAvailable={showAnswerGateVisible}
						checked={Boolean(reorderChecked[index])}
						revealed={Boolean(reorderRevealed[index])}
						skipped={Boolean(reorderSkipped[index])}
						onPlacedChange={(ids) => {
							placedByStep[index] = ids;
							schedulePersist(index);
						}}
						onCheck={() => {
							reorderChecked[index] = true;
							const correctNow = stepCurrentlyCorrect(index);
							recordExamAttempt(index, correctNow);
							if (!correctNow) recordFailedAttempt(index);
							flushPersist(index);
						}}
						onReveal={() => {
							reorderRevealed[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === "order"}
					<OrderStep
						{examMode}
						{step}
						placed={placedByStep[index] ??
							step.items.map((it) => it.id)}
						showAnswerAvailable={showAnswerGateVisible}
						checked={Boolean(reorderChecked[index])}
						revealed={Boolean(reorderRevealed[index])}
						skipped={Boolean(reorderSkipped[index])}
						onPlacedChange={(ids) => {
							placedByStep[index] = ids;
							schedulePersist(index);
						}}
						onCheck={() => {
							reorderChecked[index] = true;
							const correctNow = stepCurrentlyCorrect(index);
							recordExamAttempt(index, correctNow);
							if (!correctNow) recordFailedAttempt(index);
							flushPersist(index);
						}}
						onReveal={() => {
							reorderRevealed[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === "match"}
					<MatchStep
						{examMode}
						{step}
						selections={matchSelections[index] ?? {}}
						checked={Boolean(matchChecked[index])}
						revealed={Boolean(matchRevealed[index])}
						skipped={Boolean(matchSkipped[index])}
						showAnswerAvailable={showAnswerGateVisible}
						onSelect={(pairId, right) => {
							if (!matchSelections[index])
								matchSelections[index] = {};
							matchSelections[index][pairId] = right;
							schedulePersist(index);
						}}
						onSelectionsChange={(sels) => {
							matchSelections[index] = { ...sels };
							schedulePersist(index);
						}}
						onCheck={() => {
							matchChecked[index] = true;
							const correctNow = stepCurrentlyCorrect(index);
							recordExamAttempt(index, correctNow);
							if (!correctNow) recordFailedAttempt(index);
							flushPersist(index);
						}}
						onReveal={() => {
							matchRevealed[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === "labelDiagram"}
					<LabelDiagramStep
						{examMode}
						{step}
						selections={matchSelections[index] ?? {}}
						checked={Boolean(matchChecked[index])}
						revealed={Boolean(matchRevealed[index])}
						skipped={Boolean(matchSkipped[index])}
						showAnswerAvailable={showAnswerGateVisible}
						onSelectionsChange={(sels) => {
							matchSelections[index] = { ...sels };
							schedulePersist(index);
						}}
						onCheck={() => {
							matchChecked[index] = true;
							const correctNow = stepCurrentlyCorrect(index);
							recordExamAttempt(index, correctNow);
							if (!correctNow) recordFailedAttempt(index);
							flushPersist(index);
						}}
						onReveal={() => {
							matchRevealed[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === "diagramSpotbug"}
					<DiagramSpotbugStep
						{examMode}
						{step}
						selections={matchSelections[index] ?? {}}
						checked={Boolean(matchChecked[index])}
						revealed={Boolean(matchRevealed[index])}
						skipped={Boolean(matchSkipped[index])}
						showAnswerAvailable={showAnswerGateVisible}
						onSelectionsChange={(sels) => {
							matchSelections[index] = { ...sels };
							schedulePersist(index);
						}}
						onCheck={() => {
							matchChecked[index] = true;
							const correctNow = stepCurrentlyCorrect(index);
							recordExamAttempt(index, correctNow);
							if (!correctNow) recordFailedAttempt(index);
							flushPersist(index);
						}}
						onReveal={() => {
							matchRevealed[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === "stageOrder"}
					<StageOrderStep
						{examMode}
						{step}
						selections={matchSelections[index] ?? {}}
						checked={Boolean(matchChecked[index])}
						revealed={Boolean(matchRevealed[index])}
						skipped={Boolean(matchSkipped[index])}
						showAnswerAvailable={showAnswerGateVisible}
						onSelectionsChange={(sels) => {
							matchSelections[index] = { ...sels };
							schedulePersist(index);
						}}
						onCheck={() => {
							matchChecked[index] = true;
							const correctNow = stepCurrentlyCorrect(index);
							recordExamAttempt(index, correctNow);
							if (!correctNow) recordFailedAttempt(index);
							flushPersist(index);
						}}
						onReveal={() => {
							matchRevealed[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === "trace"}
					<TraceStep
						{examMode}
						{step}
						picked={picked[index]}
						skipped={Boolean(choiceSkipped[index])}
						showAnswerAvailable={showAnswerGateVisible}
						onShowAnswer={() => {
							choiceSkipped[index] = true;
							flushPersist(index);
						}}
						name={"trace-" + index}
						stage={traceStage}
						onPick={(ci) => {
							picked[index] = ci;
							const correctNow = stepCurrentlyCorrect(index);
							recordExamAttempt(index, correctNow);
							if (!correctNow) recordFailedAttempt(index);
							schedulePersist(index);
						}}
					/>
				{:else if step.type === "spotbug"}
					<SpotbugStep
						{examMode}
						{step}
						pickedLine={spotLineByStep[index]}
						checked={Boolean(spotChecked[index])}
						revealed={Boolean(spotRevealed[index])}
						skipped={Boolean(spotSkipped[index])}
						showAnswerAvailable={showAnswerGateVisible}
						onPick={(line) => {
							spotLineByStep[index] = line;
							schedulePersist(index);
						}}
						onCheck={() => {
							spotChecked[index] = true;
							const correctNow = stepCurrentlyCorrect(index);
							recordExamAttempt(index, correctNow);
							if (!correctNow) recordFailedAttempt(index);
							flushPersist(index);
						}}
						onReveal={() => {
							spotLineByStep[index] = step.bugLine;
							spotRevealed[index] = true;
							flushPersist(index);
						}}
					/>
				{:else if step.type === "recall"}
					<RecallStep
						{examMode}
						submitted={examResult !== null}
						{step}
						choiceAnswers={recallChoiceByStep[index] ?? {}}
						textAnswers={recallTextByStep[index] ?? {}}
						checked={Boolean(recallChecked[index])}
						revealed={Boolean(recallRevealed[index])}
						skipped={Boolean(recallSkipped[index])}
						showAnswerAvailable={showAnswerGateVisible}
						closing={isLast}
						{nextConcept}
						{finished}
						probe={lesson.probe ?? false}
						sources={lesson.sources}
						onChoice={(blankId, ci) => {
							if (!recallChoiceByStep[index])
								recallChoiceByStep[index] = {};
							recallChoiceByStep[index][blankId] = ci;
							schedulePersist(index);
						}}
						onText={(blankId, text) => {
							if (!recallTextByStep[index])
								recallTextByStep[index] = {};
							recallTextByStep[index][blankId] = text;
							schedulePersist(index);
						}}
						onCheck={() => {
							recallChecked[index] = true;
							const correctNow = stepCurrentlyCorrect(index);
							recordExamAttempt(index, correctNow);
							if (!correctNow) recordFailedAttempt(index);
							flushPersist(index);
						}}
						onReveal={() => {
							recallRevealed[index] = true;
							flushPersist(index);
						}}
						onFinish={() =>
							void (examMode ? submitExam() : finishLesson())}
					/>
				{:else if step.type === "recap"}
					<RecapStep
						{step}
						{finished}
						{nextConcept}
						{examMode}
						submitted={examResult !== null}
						probe={lesson.probe ?? false}
						sources={lesson.sources}
						onFinish={() =>
							void (examMode ? submitExam() : finishLesson())}
					/>
				{:else}
					<div
						class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
						role="note"
					>
						<p>
							Unknown step type: <span class="font-mono">
								{String(
									(step as unknown as { type?: unknown })
										.type ?? "unknown",
								)}
							</span>. This step cannot be rendered. The lesson
							data needs a step type the player knows; other steps
							still work.
						</p>
					</div>
				{/if}
				{#if step.type !== "edit" && step.type !== "showCode" && step.type !== "fill" && step.type !== "run" && !examMode}
					<div class="mt-4">
						<AiExplainPanel
							trackTitle={breadcrumbTrack}
							lessonTitle={lesson.title}
							stepType={step.type}
							contextText={aiContext}
							lang={aiFallbackLang}
							storageKey={"ai:" +
								trackId +
								":" +
								lesson.id +
								":" +
								index}
						/>
					</div>
				{/if}
			{/key}
		{/if}
	</div>

	{#if examResult}
		<section
			aria-label="Exam result"
			class="mt-6 rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-4 shadow-sm sm:p-5"
		>
			<h2 class="text-lg font-semibold">
				{examResult.passed ? "Exam passed" : "Exam not passed"}
			</h2>
			<p class="mt-2">
				Score: <span class="font-semibold">{examResult.percent}%</span>
				({examResult.correct} of {examResult.total} graded steps correct).
				Pass mark: {lesson.exam?.passPercent}%.
			</p>
			<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
				Time used: {formatClock(examResult.timeUsedSeconds)}
			</p>
		</section>
	{/if}
	{#if finished}
		<nav
			aria-label="Lesson complete"
			class="sticky bottom-0 z-10 mt-6 flex min-w-0 flex-wrap items-center gap-3 border-t border-neutral-200 bg-paper px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-pine-800 dark:bg-pine-900"
		>
			{#if nextLesson}<a
					href={nextLesson.href}
					class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-5 py-2 font-medium hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
				>
					{#if lesson.probe}Concept tested out · Next lesson: {nextLesson.title}{:else}Next
						lesson: {nextLesson.title}{/if}
				</a>{:else if lesson.probe}<p
					role="status"
					class="inline-flex min-h-11 items-center rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100"
				>
					Concept tested out
				</p>{/if}
			{#if recordProgress && !lesson.probe && !previouslyFinished}
				<Button
					type="button"
					variant="outline"
					onclick={() => void downloadProgressExport()}
					class="min-h-11 rounded-lg border-neutral-300 bg-white px-4 py-2 hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100"
				>
					Export a backup of your progress
				</Button>
				<p
					class="w-full text-sm text-neutral-600 dark:text-neutral-400"
				>
					Keep a copy. Clearing browser data deletes progress on this
					device.
				</p>
			{/if}
			{#if recordProgress}
				<Button
					type="button"
					variant="outline"
					onclick={() => void syncProgressFromComplete()}
					disabled={syncingProgress}
					class="min-h-11 rounded-lg border-neutral-300 bg-white px-4 py-2 hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100"
				>
					{syncingProgress ? "Syncing…" : "Sync progress"}
				</Button>
				{#if syncProgressMessage}
					<p
						class="w-full text-sm text-neutral-600 dark:text-neutral-400"
						aria-live="polite"
					>
						{syncProgressMessage}
					</p>
				{/if}
			{/if}
			{#if !embedded}<a
					href={moduleHref}
					class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
				>
					Back to module
				</a>{/if}
			{#if !embedded}<a
					href="/"
					class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
				>
					Home
				</a>{/if}
		</nav>
	{:else if examResult && !examResult.passed}
		<div class="mt-6 flex min-w-0 flex-wrap items-center gap-3">
			<Button
				type="button"
				variant="default"
				onclick={retryExam}
				class="min-h-11 rounded-lg px-5 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
			>
				Retry exam
			</Button>
			{#if !embedded}<a
					href={moduleHref}
					class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
				>
					Back to module
				</a>{/if}
			{#if !embedded}<a
					href="/"
					class="inline-flex min-h-11 items-center rounded-lg border border-neutral-300 dark:border-pine-800 bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none"
				>
					Home
				</a>{/if}
		</div>
	{:else}
		<div
			bind:clientHeight={footerHeight}
			class={embedded
				? "mt-6 flex min-w-0 flex-wrap items-center justify-between gap-3"
				: "sticky bottom-0 z-10 mt-6 flex min-w-0 items-center justify-between gap-3 border-t border-neutral-200 bg-paper px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 dark:border-pine-800 dark:bg-pine-900"}
		>
			{#if !embedded}
				<Button
					type="button"
					variant="outline"
					class="min-h-11 rounded-lg border-neutral-300 bg-white px-4 py-2 hover-surface focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 dark:border-pine-800 dark:bg-pine-800 dark:text-neutral-100"
					disabled={index === 0 &&
						focusIndex === 0 &&
						diagramStage === 0 &&
						traceStage === 0}
					onclick={back}
				>
					Back
				</Button>
			{/if}
			{#if examMode && !examStarted}
				<p
					id="player-next-hint"
					class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400"
				>
					Press Start when you are ready.
				</p>
			{:else if step?.type === "fill" && !canNext}
				<p
					id="player-next-hint"
					class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400"
				>
					{examMode
						? "Press Check to record your answer; feedback comes when you submit the exam."
						: fillAllAnswered
							? "Press Check; correct answers unlock Next."
							: "Answer every blank, then Check."}
				</p>
			{:else if step?.type === "edit" && !canNext}
				<p
					id="player-next-hint"
					class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400"
				>
					{examMode
						? "Run Check to record this attempt."
						: "Check, submit as attested, or skip to unlock Next."}
				</p>
			{:else if (step?.type === "parsons" || step?.type === "order") && !canNext}
				<p
					id="player-next-hint"
					class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400"
				>
					{examMode
						? "Arrange the items, then press Check to record your answer."
						: "Arrange the items, then press Check."}
				</p>
			{:else if step?.type === "match" && !canNext}
				<p
					id="player-next-hint"
					class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400"
				>
					{examMode
						? "Choose a match for every item, then press Check to record your answer."
						: "Choose a match for every item, then press Check."}
				</p>
			{:else if step?.type === "labelDiagram" && !canNext}
				<p
					id="player-next-hint"
					class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400"
				>
					{examMode
						? "Place a label on every box, then press Check to record your answer."
						: "Place a label on every box, then press Check."}
				</p>
			{:else if step?.type === "diagramSpotbug" && !canNext}
				<p
					id="player-next-hint"
					class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400"
				>
					{examMode
						? "Click the flawed box or arrow, then press Check to record your answer."
						: "Click the flawed box or arrow, then press Check."}
				</p>
			{:else if step?.type === "stageOrder" && !canNext}
				<p
					id="player-next-hint"
					class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400"
				>
					{examMode
						? "Tap the boxes in order, then press Check to record your answer."
						: "Tap the boxes in order, then press Check."}
				</p>
			{:else if step?.type === "spotbug" && !canNext}
				<p
					id="player-next-hint"
					class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400"
				>
					{examMode
						? "Click the buggy line, then press Check to record your answer."
						: "Click the buggy line, then press Check."}
				</p>
			{:else if step?.type === "recall" && !canNext}
				<p
					id="player-next-hint"
					class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400"
				>
					{examMode
						? "Fill every blank, then press Check to record your answer."
						: "Fill every blank, then press Check."}
				</p>
			{:else if (step?.type === "predict" || step?.type === "quiz" || step?.type === "trace") && !canNext}
				<p
					id="player-next-hint"
					class="min-w-0 text-center text-xs text-neutral-600 dark:text-neutral-400"
				>
					{picked[index] === undefined
						? "Choose an answer to continue."
						: "Not quite. Try another answer, or use Show answer after two tries."}
				</p>
			{:else}
				<span></span>
			{/if}
			{#if step?.type !== "recap" && !(step?.type === "recall" && isLast)}
				<Button
					type="button"
					variant="default"
					class="min-h-11 shrink-0 rounded-lg px-5 py-2 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
					aria-describedby={(examMode && !examStarted) ||
					(!canNext &&
						!(
							step?.type === "trace" &&
							traceStage < traceMaxStage &&
							!traceBlockedAtQuestion
						))
						? "player-next-hint"
						: undefined}
					disabled={(examMode && !examStarted) ||
						(!canNext &&
							!(
								step?.type === "trace" &&
								traceStage < traceMaxStage &&
								!traceBlockedAtQuestion
							)) ||
						isLast}
					onclick={advance}
				>
					Next
				</Button>
			{:else}
				<span></span>
			{/if}
		</div>
	{/if}
</section>

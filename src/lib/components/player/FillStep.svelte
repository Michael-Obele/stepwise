<script lang="ts">
	import { tick } from 'svelte';
import { Button } from '#lib/components/ui/button/index.js';
import { Label } from '#lib/components/ui/label/index.js';
import * as Select from '#lib/components/ui/select/index.js';
	import type { FillStep, HighlightToken } from '#lib/content/types';
	import { runCode } from '#lib/remote/index';
	import { encodeRunnerCode, runProfileForLang, runSnippet } from '#lib/runner/clientRun';
	import { hasEntrypoint } from '#lib/runner/entrypoint';
	import type { RunResult } from '#lib/runner/profiles';
	import { buildFillCode } from '#lib/runner/snippet';
	import { buildFixPrompt } from '#lib/content/fixprompt';
	import OutputPanel from './OutputPanel.svelte';
	import DocsLine from './DocsLine.svelte';
	import SayText from './SayText.svelte';
	import ShowAnswerGate from './ShowAnswerGate.svelte';
	import AiExplainPanel from './AiExplainPanel.svelte';
	import { extractStepContext } from '#lib/ai/explain';
	let {
		step,
		answers,
		checked,
		skipped,
		examMode = false,
		lang = '',
		sources = [],
		showAnswerAvailable = false,
		trackTitle,
		lessonTitle,
		aiStorageKey,
		onAnswer,
		onCheck,
		onSkip
	}: {
		step: FillStep;
		examMode?: boolean;
		// Fill steps carry no lang of their own; Player passes trackId
		// (a language slug), which drives profile and entrypoint checks.
		lang?: string;
		sources?: string[];
		answers: Record<string, number>;
		checked: boolean;
		skipped: boolean;
		showAnswerAvailable?: boolean;
		trackTitle: string;
		lessonTitle: string;
		aiStorageKey: string;
		onAnswer: (blankId: string, choiceIndex: number) => void;
		onCheck: () => void;
		onSkip: () => void;
	} = $props();

	const parts = $derived(step.code.split(/(\{\{[^}]+\}\})/g));
	const allAnswered = $derived(step.blanks.every((b) => answers[b.id] !== undefined));
	// Run shows the substituted program (right or wrong picks). Exam stays
	// run-free: output would reveal answers before submit. Runs never
	// check, persist, or grade anything.
	const profile = $derived(runProfileForLang(lang));
	const noRunner = $derived(profile === null);
	const substitutedCode = $derived(buildFillCode(step.code, step.blanks, answers));
	const aiContext = $derived.by(() => {
		const base = extractStepContext(step);
		const hasSelection = step.blanks.some((b) => answers[b.id] !== undefined);
		return hasSelection ? base + '\n\nCode with your current picks:\n' + substitutedCode : base;
	});
	const runnable = $derived(hasEntrypoint(lang, substitutedCode));
	let busy = $state(false);
	let result = $state<RunResult | undefined>(undefined);
	let via = $state<string | undefined>(undefined);
	// Only Run-button output failures get a fix prompt (substituted code +
	// error); wrong-choice feedback has no output panel and stays prompt-free.
	const fixPrompt = $derived.by(() => {
		if (!result) return undefined;
		const errorText =
			result.kind === 'tests-failed'
				? result.detail
				: result.kind === 'ran' && result.stderr.trim().length > 0
					? [result.stdout, result.stderr].filter((part) => part.length > 0).join('\n')
					: '';
		if (!errorText) return undefined;
		return buildFixPrompt({
			title: 'Stepwise fill step',
			trackId: lang,
			stepType: 'fill',
			code: substitutedCode,
			errorText
		});
	});
	let prevCode = '';
	$effect(() => {
		if (prevCode !== '' && prevCode !== substitutedCode) {
			result = undefined;
			via = undefined;
		}
		prevCode = substitutedCode;
	});
	async function execute() {
		if (!profile || busy || !runnable) return;
		const code = substitutedCode;
		busy = true;
		result = undefined;
		via = undefined;
		try {
			const outcome = await runSnippet({
				profile,
				code,
				submitToServer: async () => {
					runCode.fields.profile.set(profile);
					runCode.fields.code.set(encodeRunnerCode(code));
					runCode.fields.testFiles.set('{}');
					runCode.fields.files.set('{}');
					runCode.fields.argv.set('[]');
					runCode.fields.stdin.set(JSON.stringify(''));
					await tick();
					await runCode.submit();
					return runCode.result;
				},
			});
			result = outcome.result;
			via = outcome.via;
		} finally {
			busy = false;
		}
	}
	const allCorrect = $derived(step.blanks.every((b) => answers[b.id] === b.answerIndex));
	const checkedBoxClass = $derived(
		allCorrect
			? 'space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'
			: 'space-y-1 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-950 dark:border-red-800 dark:bg-red-950 dark:text-red-100'
	);

	function blankIdFor(part: string): string | null {
		if (!part.startsWith('{{') || !part.endsWith('}}')) return null;
		return part.slice(2, -2);
	}
	function blankFor(blankId: string) {
		return step.blanks.find((b) => b.id === blankId);
	}
	function selectWidth(blankId: string): number {
		const blank = blankFor(blankId);
		if (!blank) return 12;
		const longest = Math.max(...blank.choices.map((c) => c.length), 6);
		return longest + 4;
	}
	function handleSelect(blankId: string, value: string) {
		if (value !== '') onAnswer(blankId, Number(value));
	}	type HlSeg = { kind: 'text'; text: string; token: HighlightToken } | { kind: 'select'; blankId: string };
	// Server tokenized fill code with each {{id}} replaced by the word 'blank'.
	// Split tokens at the placeholder spans computed from the original {{id}}
	// offsets (never a naive split on the substring "blank", which would cut
	// real identifiers/strings containing it). Any mismatch -> null -> plain.
	const highlightedLines = $derived.by((): HlSeg[][] | null => {
		const hc = step.highlightedCode;
		if (!hc) return null;
		const codeLines = step.code.split('\n');
		if (hc.lines.length !== codeLines.length) return null;
		const out: HlSeg[][] = [];
		for (let li = 0; li < codeLines.length; li++) {
			const tokens = hc.lines[li] ?? [];
			const expected = codeLines[li].replace(/\{\{[^}]+\}\}/g, 'blank');
			if (tokens.map((t) => t.text).join('') !== expected) return null;
			const spans: { start: number; end: number; blankId: string }[] = [];
			let expPos = 0;
			for (const part of codeLines[li].split(/(\{\{[^}]+\}\})/g)) {
				const bid = blankIdFor(part);
				if (bid !== null) {
					if (!blankFor(bid)) return null;
					spans.push({ start: expPos, end: expPos + 5, blankId: bid });
					expPos += 5;
				} else expPos += part.length;
			}
			const ranges: { start: number; end: number }[] = [];
			let tp = 0;
			for (const t of tokens) { ranges.push({ start: tp, end: tp + t.text.length }); tp += t.text.length; }
			for (const sp of spans) { if (!ranges.some((r) => r.start <= sp.start && sp.end <= r.end)) return null; }
			const segs: HlSeg[] = [];
			tokens.forEach((token, ti) => {
				const r = ranges[ti];
				let cursor = r.start;
				for (const sp of spans) {
					if (sp.start >= r.end || sp.end <= r.start) continue;
					if (sp.start > cursor) segs.push({ kind: 'text', text: token.text.slice(cursor - r.start, sp.start - r.start), token });
					segs.push({ kind: 'select', blankId: sp.blankId });
					cursor = sp.end;
				}
				if (cursor < r.end) segs.push({ kind: 'text', text: token.text.slice(cursor - r.start), token });
			});
			out.push(segs);
		}
		return out;
	});

</script>

{#snippet blankSelect(blankId: string)}
	{@const blank = blankFor(blankId)}
	<Label class="sr-only" for="fill-{blankId}">Choose blank {blankId}</Label>
	<Select.Root
		type="single"
		value={answers[blankId] !== undefined ? String(answers[blankId]) : ''}
		onValueChange={(v) => blank && handleSelect(blankId, v)}
		items={blank ? blank.choices.map((choice, ci) => ({ value: String(ci), label: choice })) : []}
	>
		<Select.Trigger
			id="fill-{blankId}"
			style="width: {blank ? selectWidth(blankId) + 5 : 17}ch"
			class="mx-1 inline-flex min-h-11 max-w-none items-center rounded-md border border-neutral-400 dark:border-input bg-white dark:bg-pine-800 px-1 py-0.5 align-baseline font-mono text-sm text-neutral-900 dark:text-neutral-100 focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 focus-visible:outline-none"
		>
			<Select.Value placeholder="choose" />
		</Select.Trigger>
		<Select.Content>
			{#if blank}
				{#each blank.choices as choice, ci}<Select.Item value={String(ci)} label={choice}>{choice}</Select.Item>{/each}
			{/if}
		</Select.Content>
	</Select.Root>
{/snippet}

<SayText text={step.say} class="mb-4 leading-relaxed" />
<DocsLine {sources} />

{#if highlightedLines}
<div class="min-w-0 overflow-x-auto rounded-xl bg-paper dark:bg-surface-panel p-4 text-neutral-900 dark:text-neutral-100">
	<div class="min-w-max font-mono text-sm leading-7 whitespace-pre">
		{#each highlightedLines as segs, li}{#if li > 0}{'\n'}{/if}{#each segs as seg}{#if seg.kind === 'select'}{@render blankSelect(seg.blankId)}{:else if seg.token.light}<span class="sw-token" style="--sw-light:{seg.token.light}{seg.token.dark ? ';--sw-dark:' + seg.token.dark : ''}">{seg.text}</span>{:else}{seg.text}{/if}{/each}{/each}
	</div>
</div>
{:else}
<div class="min-w-0 overflow-x-auto rounded-xl bg-paper dark:bg-surface-panel p-4 text-neutral-900 dark:text-neutral-100">
	<div class="min-w-max font-mono text-sm leading-7 whitespace-pre">
		{#each parts as part, pi}
			{@const blankId = blankIdFor(part)}
			{#if blankId !== null && blankFor(blankId)}
				{@render blankSelect(blankId)}
			{:else}<span>{part}</span>{/if}
		{/each}
	</div>
</div>
{/if}

<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
	{#if skipped && !examMode}
		<div class="rounded-xl bg-neutral-100 dark:bg-pine-800 p-3 text-sm text-neutral-800 dark:text-neutral-200">
			<p>Task skipped. Correct answers:</p>
			<ul class="mt-1 list-disc space-y-1 pl-5">
				{#each step.blanks as blank, bi}<li>Blank {bi + 1}: {blank.choices[blank.answerIndex]}</li>{/each}
			</ul>
			<p class="mt-1">Expected output was: {step.expectedOutput}</p>
		</div>
	{:else if checked && !examMode}
		<ul class={checkedBoxClass}>
			{#each step.blanks as blank, bi}
				{#if answers[blank.id] === blank.answerIndex}
					<li><span class="font-semibold text-emerald-600 dark:text-emerald-400" aria-hidden="true">✓</span> Blank {bi + 1}: correct.</li>
				{:else}
					<li><span class="font-semibold text-red-500 dark:text-red-400" aria-hidden="true">!</span> Blank {bi + 1}: not yet. <SayText text={blank.why} allowLinks /></li>
				{/if}
			{/each}
			{#if step.blanks.every((b) => answers[b.id] === b.answerIndex)}
				<li class="font-medium">All blanks correct. Expected output: {step.expectedOutput}</li>
			{/if}
		</ul>

	{/if}
</div>

<div class="mt-4 flex flex-wrap gap-2">
	<Button variant="default"
		type="button"
		disabled={!allAnswered}
		aria-describedby={!allAnswered ? 'fill-check-hint' : undefined}
		onclick={onCheck}
		class="rounded-md bg-emerald-700 px-4 py-2 min-h-11 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 hover:bg-emerald-700"
	>Check</Button>
	{#if !allAnswered}<p id="fill-check-hint" class="self-center text-xs text-neutral-600 dark:text-neutral-400">Pick an answer for every blank first.</p>{/if}
</div>

<ShowAnswerGate visible={showAnswerAvailable && !examMode && !skipped} onShowAnswer={onSkip} />

{#if !examMode && allAnswered}
	{#if noRunner}
		<div class="mt-3"><OutputPanel title="Output" result={{ kind: 'skipped', reason: 'No runner for this language yet. This code cannot run here.' }} /></div>
	{:else}
		<form {...runCode} class="hidden" aria-hidden="true">
			<input {...runCode.fields.profile.as('text', 'go-run')} />
			<input {...runCode.fields.code.as('text', '')} />
			<input {...runCode.fields.testFiles.as('text', '{}')} />
			<input {...runCode.fields.files.as('text', '{}')} />
			<input {...runCode.fields.argv.as('text', '[]')} />
			<input {...runCode.fields.stdin.as('text', '')} />
		</form>
		<div class="mt-3 flex flex-col items-start gap-1">
			<Button variant="default"
				type="button"
				disabled={busy || !runnable}
				aria-describedby={!runnable ? 'fill-run-hint' : undefined}
				onclick={() => void execute()}
				class="rounded-md bg-neutral-900 px-4 py-2 min-h-11 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 hover:bg-neutral-900 dark:hover:bg-neutral-100"
			>{busy ? 'Running…' : 'Run'}</Button>
			{#if !runnable}<p id="fill-run-hint" class="max-w-xs text-xs text-neutral-600 dark:text-neutral-400">This example is not a complete program to run.</p>{/if}
		</div>
		<p class="sr-only" aria-live="polite">{busy ? 'Running. Please wait.' : ''}</p>
		{#if result}
			<div class="mt-3"><OutputPanel title="Output" {result} {via} {fixPrompt} onRetry={() => void execute()} /></div>
		{/if}
	{/if}
{/if}
{#if !examMode}
	<div class="mt-4"><AiExplainPanel trackTitle={trackTitle} lessonTitle={lessonTitle} stepType="fill" contextText={aiContext} storageKey={aiStorageKey} /></div>
{/if}

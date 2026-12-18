<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
import { Button } from '#lib/components/ui/button/index.js';
import { Label } from '#lib/components/ui/label/index.js';
	import type { DiagramStep } from '#lib/content/types';
	import SayText from './SayText.svelte';
	let {
		step,
		stage,
		onStage
	}: { step: DiagramStep; stage: number; onStage?: (stage: number) => void } = $props();

	const maxStage = $derived(step.visual.highlights.length);
	const stageCount = $derived(maxStage + 1);
	const currentNote = $derived(stage >= 1 ? (step.stageNotes?.[stage - 1] ?? '') : '');

	// Motion gate (design 3.7.2): transitions and auto-play run only when motion is allowed.
	// Learner setting lives on <html data-motion> (set by the layout from the progress store);
	// 'system' falls back to the OS prefers-reduced-motion media query.
	let motionOk = $state(true);
	onMount(() => {
		const ds = document.documentElement.dataset.motion;
		motionOk =
			ds === 'full' ? true : ds === 'reduce' ? false : !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	});
	const animateTransitions = $derived(step.animate === true && motionOk);

	let playing = $state(false);
	let timer: ReturnType<typeof setInterval> | undefined;
	let stageRef = $state(0);
	$effect(() => {
		stageRef = stage;
	});
	function stopPlay() {
		playing = false;
		if (timer) {
			clearInterval(timer);
			timer = undefined;
		}
	}
	function togglePlay() {
		if (playing) {
			stopPlay();
			return;
		}
		if (!motionOk || maxStage < 1) return;
		if (stageRef >= maxStage) onStage?.(0);
		playing = true;
		timer = setInterval(() => {
			if (stageRef >= maxStage) {
				stopPlay();
				return;
			}
			onStage?.(stageRef + 1);
		}, 1200);
	}
	onDestroy(stopPlay);
	function scrub(event: Event) {
		stopPlay();
		onStage?.(Number((event.currentTarget as HTMLInputElement).value));
	}

	type Node = DiagramStep['visual']['nodes'][number];
	type Pos = { node: Node; x: number; y: number };

	const NW = 168;
	const NH = 64;
	const GAPX = 32;
	const GAPY = 24;

	const currentIds = $derived(stage === 0 ? step.visual.start : (step.visual.highlights[stage - 1] ?? []));
	const currentSet = $derived(new Set(currentIds));
	const nodeById = $derived(new Map(step.visual.nodes.map((n) => [n.id, n])));
	const highlightedLabels = $derived(
		currentIds.map((id) => nodeById.get(id)?.label).filter((label): label is string => Boolean(label))
	);
	const summary = $derived(
		(step.stageNotes
			? 'Stage ' + (stage + 1) + ' of ' + stageCount + '. ' + (currentNote ? currentNote + ' ' : '')
			: '') +
			step.caption +
			' Highlighted: ' +
			(highlightedLabels.length > 0 ? highlightedLabels.join(', ') : 'none') +
			'.'
	);

	function layout(): Pos[] {
		const kind = step.visual.kind;
		const nodes = step.visual.nodes;
		if (kind === 'boxes') {
			const cols = Math.max(1, Math.ceil(Math.sqrt(nodes.length)));
			return nodes.map((node, i) => ({
				node,
				x: 8 + (i % cols) * (NW + GAPX),
				y: 8 + Math.floor(i / cols) * (NH + GAPY)
			}));
		}
		if (kind === 'stack') {
			return nodes.map((node, i) => ({ node, x: 8, y: 8 + i * (NH + GAPY) }));
		}
		if (kind === 'timeline') {
			return nodes.map((node, i) => ({ node, x: 8 + i * (NW + GAPX), y: 8 }));
		}
		// flow: longest-path columns
		const depth = new Map<string, number>(nodes.map((n) => [n.id, 0]));
		for (let iter = 0; iter < nodes.length + 1; iter++) {
			for (const edge of step.visual.edges) {
				const fromDepth = depth.get(edge.from) ?? 0;
				const toDepth = depth.get(edge.to) ?? 0;
				if (toDepth < fromDepth + 1) depth.set(edge.to, fromDepth + 1);
			}
		}
		const rowInColumn = new Map<number, number>();
		return nodes.map((node) => {
			const col = depth.get(node.id) ?? 0;
			const row = rowInColumn.get(col) ?? 0;
			rowInColumn.set(col, row + 1);
			return { node, x: 8 + col * (NW + 44), y: 8 + row * (NH + GAPY) };
		});
	}

	const positions = $derived(layout());
	const posById = $derived(new Map(positions.map((p) => [p.node.id, p])));
	const width = $derived(positions.reduce((max, p) => Math.max(max, p.x + NW), 0) + 16);
	const height = $derived(positions.reduce((max, p) => Math.max(max, p.y + NH), 0) + 16);
	const isTimeline = $derived(step.visual.kind === 'timeline');

	function wrap(text: string, maxChars: number): string[] {
		const words = text.split(/\s+/).filter(Boolean);
		const lines: string[] = [];
		let current = '';
		for (const word of words) {
			if (current === '') {
				current = word;
			} else if ((current + ' ' + word).length <= maxChars) {
				current = current + ' ' + word;
			} else {
				lines.push(current);
				current = word;
			}
			if (lines.length >= 3) break;
		}
		if (lines.length < 3 && current !== '') lines.push(current);
		if (lines.length === 3 && words.length > 0) {
			const joined = lines.join(' ');
			const all = words.join(' ');
			if (joined.length < all.length) lines[2] = lines[2].slice(0, Math.max(0, maxChars - 1)) + '…';
		}
		return lines.length > 0 ? lines : [''];
	}

	function labelLines(node: Node): string[] {
		return wrap(node.label, 20);
	}
	function shortSub(sub: string | undefined): string {
		if (!sub) return '';
		return sub.length > 26 ? sub.slice(0, 25) + '…' : sub;
	}
	function centerY(pos: Pos, index: number, totalLines: number): number {
		const blockTop = pos.y + NH / 2 - ((totalLines - 1) * 15) / 2;
		return blockTop + index * 15 + 4;
	}
	function edgeGeom(fromId: string, toId: string) {
		const a = posById.get(fromId);
		const b = posById.get(toId);
		if (!a || !b) return null;
		const ax = a.x + NW / 2;
		const ay = a.y + NH / 2;
		const bx = b.x + NW / 2;
		const by = b.y + NH / 2;
		const dx = bx - ax;
		const dy = by - ay;
		const len = Math.hypot(dx, dy) || 1;
		const ux = dx / len;
		const uy = dy / len;
		function trim(dirX: number, dirY: number): number {
			let t = 9999;
			if (Math.abs(dirX) > 0.001) t = Math.min(t, NW / 2 / Math.abs(dirX));
			if (Math.abs(dirY) > 0.001) t = Math.min(t, NH / 2 / Math.abs(dirY));
			return t === 9999 ? 0 : t;
		}
		const ta = trim(ux, uy) + 2;
		const tb = trim(ux, uy) + 4;
		return {
			x1: ax + ux * ta,
			y1: ay + uy * ta,
			x2: bx - ux * tb,
			y2: by - uy * tb,
			mx: (ax + bx) / 2,
			my: (ay + by) / 2 - 4
		};
	}
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />

<p aria-live="polite" aria-atomic="true" class="mb-2 font-medium">{summary}</p>

<div class="min-w-0 overflow-x-auto rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-2">
	<svg viewBox="0 0 {width} {height}" width={width} height={height} role="img" aria-label={summary} class={isTimeline ? 'h-auto w-full min-w-[560px]' : 'h-auto max-w-none'}>
		<defs>
			<marker id="stepwise-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
				<path d="M0,0 L8,4 L0,8 z" fill="var(--diagram-edge)"></path>
			</marker>
		</defs>
		{#each step.visual.edges as edge}
			{@const geom = edgeGeom(edge.from, edge.to)}
			{#if geom}
				<line x1={geom.x1} y1={geom.y1} x2={geom.x2} y2={geom.y2} stroke="var(--diagram-edge)" stroke-width="1.5" marker-end="url(#stepwise-arrow)" />
				{#if edge.label}
					<text x={geom.mx} y={geom.my} text-anchor="middle" font-size="10" fill="var(--diagram-edge)">{edge.label}</text>
				{/if}
			{/if}
		{/each}
		{#each positions as pos}
			{@const isHighlighted = currentSet.has(pos.node.id)}
			{@const lines = labelLines(pos.node)}
			{@const sub = shortSub(pos.node.sub)}
			{@const total = lines.length + (sub ? 1 : 0)}
			<g>
				<rect
					x={pos.x}
					y={pos.y}
					width={NW}
					height={NH}
					rx="8"
					fill={isHighlighted ? 'var(--diagram-highlight-bg)' : 'var(--diagram-node-bg)'}
					stroke={isHighlighted ? 'var(--diagram-highlight)' : 'var(--diagram-node-stroke)'}
					stroke-width={isHighlighted ? 3.5 : 1.5}
					style={animateTransitions ? 'transition: fill 0.45s ease, stroke 0.45s ease' : undefined}
				></rect>
				{#each lines as line, li}
					<text x={pos.x + NW / 2} y={centerY(pos, li, total)} text-anchor="middle" font-size="12" font-weight={isHighlighted ? '700' : '400'} fill="var(--diagram-node-text)">{line}</text>
				{/each}
				{#if sub}
					<text x={pos.x + NW / 2} y={centerY(pos, lines.length, total)} text-anchor="middle" font-size="10" font-style="italic" fill="var(--diagram-node-text)">{sub}</text>
				{/if}
				{#if isHighlighted}
					<g>
						<circle cx={pos.x + NW - 2} cy={pos.y + 2} r="11" fill="var(--diagram-badge-bg)" stroke="var(--diagram-node-bg)" stroke-width="2"></circle>
						<text x={pos.x + NW - 2} y={pos.y + 7} text-anchor="middle" font-size="11" font-weight="700" fill="#ffffff">{stage + 1}</text>
					</g>
				{/if}
			</g>
		{/each}
	</svg>
</div>

<div class="mt-3 flex flex-wrap items-center gap-3">
	<Button variant="outline"
		type="button"
		disabled={!motionOk || maxStage < 1}
		aria-describedby={!motionOk ? 'diagram-motion-hint' : maxStage < 1 ? 'diagram-play-hint' : undefined}
		data-primary-action={!playing ? 'play' : undefined}
		onclick={togglePlay}
		class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 dark:border-input bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
	>{playing ? 'Pause' : 'Play'}</Button>
	<Label class="sr-only" for="diagram-stage">Diagram stage</Label>
	<input
		id="diagram-stage"
		type="range"
		min={0}
		max={maxStage}
		step={1}
		value={stage}
		aria-valuetext={'Stage ' + (stage + 1) + ' of ' + stageCount + (currentNote ? '. ' + currentNote : '')}
		oninput={scrub}
		class="min-h-11 min-w-40 flex-1 accent-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
	/>
	<span class="text-xs text-neutral-600 dark:text-neutral-400" aria-hidden="true">Stage {stage + 1} of {stageCount}</span>
</div>
{#if !motionOk}
	<p id="diagram-motion-hint" class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Play is off while reduced motion is on. Use Next or scrub the stage slider.</p>
{:else if maxStage < 1}
	<p id="diagram-play-hint" class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Play needs at least two stages.</p>
{/if}
{#if currentNote}
	<p class="mt-2 text-sm text-neutral-700 dark:text-neutral-300">{currentNote}</p>
{/if}

{#if stage < step.visual.highlights.length}
	<p class="mt-2 text-xs text-neutral-500 dark:text-neutral-400">Press Next to advance the highlight.</p>
{/if}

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
	let zoom = $state(100);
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
	type Pos = { node: Node; x: number; y: number; w: number; h: number };
	type NodeSize = { lines: string[]; sub: string; w: number; h: number };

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

	const sizeById = $derived.by(() => {
		const sizes = new Map<string, NodeSize>();
		for (const node of step.visual.nodes) {
			const lines = wrapWidth(node.label, 216, 14);
			const sub = node.sub ? truncateWidth(node.sub, 216, 12) : '';
			let contentW = estWidth(sub, 12);
			for (const line of lines) contentW = Math.max(contentW, estWidth(line, 14));
			const totalLines = lines.length + (sub ? 1 : 0);
			sizes.set(node.id, {
				lines,
				sub,
				w: Math.min(300, Math.max(168, Math.ceil(contentW) + 28)),
				h: Math.min(118, Math.max(64, totalLines * 17 + 24))
			});
		}
		return sizes;
	});

	function layout(): Pos[] {
		const kind = step.visual.kind;
		const nodes = step.visual.nodes;
		const cellW = nodes.reduce((max, node) => Math.max(max, sizeById.get(node.id)?.w ?? 168), 168);
		const cellH = nodes.reduce((max, node) => Math.max(max, sizeById.get(node.id)?.h ?? 64), 64);
		function sized(node: Node, x: number, y: number): Pos {
			const size = sizeById.get(node.id);
			return { node, x, y, w: size?.w ?? 168, h: size?.h ?? 64 };
		}
		if (kind === 'boxes') {
			const cols = Math.max(1, Math.ceil(Math.sqrt(nodes.length)));
			return nodes.map((node, i) =>
				sized(node, 8 + (i % cols) * (cellW + GAPX), 8 + Math.floor(i / cols) * (cellH + GAPY))
			);
		}
		if (kind === 'stack') {
			return nodes.map((node, i) => sized(node, 8, 8 + i * (cellH + GAPY)));
		}
		if (kind === 'timeline') {
			return nodes.map((node, i) => sized(node, 8 + i * (cellW + GAPX), 8));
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
		const colWidth = new Map<number, number>();
		for (const node of nodes) {
			const col = depth.get(node.id) ?? 0;
			const w = sizeById.get(node.id)?.w ?? 168;
			colWidth.set(col, Math.max(colWidth.get(col) ?? 0, w));
		}
		const colX = new Map<number, number>();
		let nextX = 0;
		for (const col of [...colWidth.keys()].sort((a, b) => a - b)) {
			colX.set(col, nextX);
			nextX += (colWidth.get(col) ?? 168) + 44;
		}
		const rowInColumn = new Map<number, number>();
		return nodes.map((node) => {
			const col = depth.get(node.id) ?? 0;
			const row = rowInColumn.get(col) ?? 0;
			rowInColumn.set(col, row + 1);
			return sized(node, 8 + (colX.get(col) ?? 0), 8 + row * (cellH + GAPY));
		});
	}

	const positions = $derived(layout());
	const posById = $derived(new Map(positions.map((p) => [p.node.id, p])));
	const width = $derived(positions.reduce((max, p) => Math.max(max, p.x + p.w), 0) + 16);
	const height = $derived(positions.reduce((max, p) => Math.max(max, p.y + p.h), 0) + 16);

	function estWidth(text: string, fontSize: number): number {
		let em = 0;
		for (const ch of text) {
			if (ch === ' ') em += 0.32;
			else if ('ilI:;.,|!'.includes(ch)) em += 0.3;
			else if ('mwMW@%'.includes(ch)) em += 0.98;
			else if (ch >= 'A' && ch <= 'Z') em += 0.74;
			else if (ch >= '0' && ch <= '9') em += 0.62;
			else em += 0.58;
		}
		return em * fontSize * 1.08;
	}
	function truncateWidth(text: string, maxW: number, fontSize: number): string {
		if (estWidth(text, fontSize) <= maxW) return text;
		let prefix = '';
		for (const ch of text) {
			if (estWidth(prefix + ch + '…', fontSize) > maxW) break;
			prefix += ch;
		}
		return prefix + '…';
	}
	function wrapWidth(text: string, maxW: number, fontSize: number): string[] {
		const words = text.split(/\s+/).filter(Boolean);
		if (words.length === 0) return [''];
		const tokens: string[] = [];
		for (const word of words) {
			if (estWidth(word, fontSize) <= maxW) {
				tokens.push(word);
				continue;
			}
			let chunk = '';
			for (const ch of word) {
				if (chunk !== '' && estWidth(chunk + ch, fontSize) > maxW) {
					tokens.push(chunk);
					chunk = ch;
				}
				else chunk += ch;
			}
			if (chunk !== '') tokens.push(chunk);
		}
		const lines: string[] = [];
		let current = '';
		for (const token of tokens) {
			if (current === '') current = token;
			else if (estWidth(current + ' ' + token, fontSize) <= maxW) current = current + ' ' + token;
			else { lines.push(current); current = token; }
		}
		if (current !== '') lines.push(current);
		if (lines.length <= 3) return lines;
		return [...lines.slice(0, 2), truncateWidth(lines.slice(2).join(' '), maxW, fontSize)];
	}
	function centerY(pos: Pos, index: number, totalLines: number): number {
		const blockTop = pos.y + pos.h / 2 - ((totalLines - 1) * 17) / 2;
		return blockTop + index * 17 + 4;
	}
	function edgeGeom(fromId: string, toId: string) {
		const a = posById.get(fromId);
		const b = posById.get(toId);
		if (!a || !b) return null;
		const ax = a.x + a.w / 2;
		const ay = a.y + a.h / 2;
		const bx = b.x + b.w / 2;
		const by = b.y + b.h / 2;
		const dx = bx - ax;
		const dy = by - ay;
		const len = Math.hypot(dx, dy) || 1;
		const ux = dx / len;
		const uy = dy / len;
		function trim(w: number, h: number, dirX: number, dirY: number): number {
			let t = 9999;
			if (Math.abs(dirX) > 0.001) t = Math.min(t, w / 2 / Math.abs(dirX));
			if (Math.abs(dirY) > 0.001) t = Math.min(t, h / 2 / Math.abs(dirY));
			return t === 9999 ? 0 : t;
		}
		const trimA = trim(a.w, a.h, ux, uy) + 2;
		const trimB = trim(b.w, b.h, ux, uy) + 4;
		const maxLabelW = Math.max(24, len - (trimA + trimB) + 12);
		return {
			x1: ax + ux * trimA,
			y1: ay + uy * trimA,
			x2: bx - ux * trimB,
			y2: by - uy * trimB,
			mx: (ax + bx) / 2,
			my: (ay + by) / 2 - 4,
			maxLabelW
		};
	}
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />

<p aria-live="polite" aria-atomic="true" class="mb-2 font-medium">{summary}</p>

<div class="min-w-0 overflow-x-auto rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-2">
	<svg viewBox="0 0 {width} {height}" width={width} height={height} role="img" aria-label={summary} class="h-auto max-w-none" style={`width: ${zoom}%; min-width: 640px`}>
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
					{@const label = truncateWidth(edge.label, geom.maxLabelW, 12)}
					<text x={geom.mx} y={geom.my} text-anchor="middle" font-size="12" fill="var(--diagram-edge)" textLength={Math.min(estWidth(label, 12), geom.maxLabelW)} lengthAdjust="spacingAndGlyphs">{label}</text>
				{/if}
			{/if}
		{/each}
		{#each positions as pos}
			{@const isHighlighted = currentSet.has(pos.node.id)}
			{@const size = sizeById.get(pos.node.id)}
			{@const lines = size?.lines ?? wrapWidth(pos.node.label, 216, 14)}
			{@const sub = size?.sub ?? (pos.node.sub ? truncateWidth(pos.node.sub, 216, 12) : '')}
			{@const total = lines.length + (sub ? 1 : 0)}
			<g>
				<rect
					x={pos.x}
					y={pos.y}
					width={pos.w}
					height={pos.h}
					rx="8"
					fill={isHighlighted ? 'var(--diagram-highlight-bg)' : 'var(--diagram-node-bg)'}
					stroke={isHighlighted ? 'var(--diagram-highlight)' : 'var(--diagram-node-stroke)'}
					stroke-width={isHighlighted ? 3.5 : 1.5}
					style={animateTransitions ? 'transition: fill 0.45s ease, stroke 0.45s ease' : undefined}
				></rect>
				{#each lines as line, li}
					<text x={pos.x + pos.w / 2} y={centerY(pos, li, total)} text-anchor="middle" font-size="14" font-weight={isHighlighted ? '700' : '400'} fill="var(--diagram-node-text)" textLength={Math.min(estWidth(line, 14), pos.w - 20)} lengthAdjust="spacingAndGlyphs">{line}</text>
				{/each}
				{#if sub}
					<text x={pos.x + pos.w / 2} y={centerY(pos, lines.length, total)} text-anchor="middle" font-size="12" font-style="italic" fill="var(--diagram-node-text)" textLength={Math.min(estWidth(sub, 12), pos.w - 20)} lengthAdjust="spacingAndGlyphs">{sub}</text>
				{/if}
				{#if isHighlighted}
					<g>
						<circle cx={pos.x + pos.w - 2} cy={pos.y + 2} r="11" fill="var(--diagram-badge-bg)" stroke="var(--diagram-node-bg)" stroke-width="2"></circle>
						<text x={pos.x + pos.w - 2} y={pos.y + 7} text-anchor="middle" font-size="12" font-weight="700" fill="#ffffff">{stage + 1}</text>
					</g>
				{/if}
			</g>
		{/each}
	</svg>
</div>

<div class="mt-3 flex flex-wrap items-center gap-3">
	<Button
		variant="outline"
		type="button"
		disabled={zoom <= 100}
		onclick={() => (zoom -= 25)}
		class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 dark:border-input bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
	>Zoom out</Button>
	<span aria-live="polite">{zoom}%</span>
	<Button
		variant="outline"
		type="button"
		disabled={zoom >= 200}
		onclick={() => (zoom += 25)}
		class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 dark:border-input bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
	>Zoom in</Button>
	<Button
		variant="outline"
		type="button"
		disabled={zoom === 100}
		onclick={() => (zoom = 100)}
		class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 dark:border-input bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
	>Reset zoom</Button>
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

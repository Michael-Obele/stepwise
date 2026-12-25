<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
import { Button } from '#lib/components/ui/button/index.js';
import { Label } from '#lib/components/ui/label/index.js';
	import type { DiagramStep } from '#lib/content/types';
	import SayText from './SayText.svelte';
	import { computeNodeSizes, curvedEdgePath, edgeGeometry, estWidth, layoutPositions, memoryRegions, sequenceMessages, truncateWidth, wrapWidth } from './diagramLayout';
	import type { DiagramPos } from './diagramLayout';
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

	const sizeById = $derived(computeNodeSizes(step.visual.nodes));

	const positions = $derived(layoutPositions(step.visual, sizeById));
	const posById = $derived(new Map(positions.map((p) => [p.node.id, p])));
	const width = $derived(positions.reduce((max, p) => Math.max(max, p.x + p.w), 0) + 16);
	const seqData = $derived(step.visual.kind === 'sequence' ? sequenceMessages(step.visual, positions) : null);
	const regions = $derived(step.visual.kind === 'memory' ? memoryRegions(positions, step.visual) : []);
	const diagramCenter = $derived.by(() => {
		if (positions.length === 0) return { x: 0, y: 0 };
		const minX = Math.min(...positions.map((p) => p.x));
		const maxX = Math.max(...positions.map((p) => p.x + p.w));
		const minY = Math.min(...positions.map((p) => p.y));
		const maxY = Math.max(...positions.map((p) => p.y + p.h));
		return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
	});
	const baseHeight = $derived(positions.reduce((max, p) => Math.max(max, p.y + p.h), 0) + 16);
	const totalHeight = $derived(step.visual.kind === 'sequence' && seqData ? Math.max(baseHeight, seqData.height) : baseHeight);

	function centerY(pos: DiagramPos, index: number, totalLines: number): number {
		const blockTop = pos.y + pos.h / 2 - ((totalLines - 1) * 17) / 2;
		return blockTop + index * 17 + 4;
	}
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />

<p aria-live="polite" aria-atomic="true" class="mb-2 font-medium">{summary}</p>

<div class="min-w-0 overflow-x-auto rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-2">
	<svg viewBox="0 0 {width} {totalHeight}" width={width} height={totalHeight} role="img" aria-label={summary} class="h-auto max-w-none" style={`width: ${zoom}%; min-width: ${Math.round((640 * zoom) / 100)}px`}>
		<defs>
			<marker id="stepwise-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
				<path d="M0,0 L8,4 L0,8 z" fill="var(--diagram-edge)"></path>
			</marker>
		</defs>
		{#if step.visual.kind === 'sequence' && seqData}
			{#each seqData.lifelines as lifeline, li (lifeline.x + '-' + li)}
				{@const actorPos = positions[li]}
				<line x1={lifeline.x} y1={lifeline.y1} x2={lifeline.x} y2={lifeline.y2} stroke="var(--diagram-edge)" stroke-width={actorPos && currentSet.has(actorPos.node.id) ? 3 : 1.5} stroke-dasharray="6 4" opacity="0.6" />
			{/each}
			{#each seqData.messages as msg, mi (msg.edge.from + '->' + msg.edge.to + '-' + mi)}
				{#if msg.self}
					<path d={`M ${msg.x1} ${msg.y} h 26 v 20 h -26`} fill="none" stroke="var(--diagram-edge)" stroke-width="1.5" stroke-dasharray={msg.edge.dashed ? '6 4' : undefined} marker-end="url(#stepwise-arrow)" />
				{:else}
					<line x1={msg.x1} y1={msg.y} x2={msg.x2} y2={msg.y} stroke="var(--diagram-edge)" stroke-width="1.5" stroke-dasharray={msg.edge.dashed ? '6 4' : undefined} marker-end="url(#stepwise-arrow)" />
				{/if}
				{#if msg.edge.label}
					{@const labelW = msg.self ? 52 : Math.min(estWidth(msg.edge.label, 13), 260)}
					{@const label = truncateWidth(msg.edge.label, labelW, 13)}
					<text x={msg.labelX} y={msg.labelY} text-anchor="middle" font-size="13" font-weight="600" fill="var(--diagram-edge)" style="paint-order: stroke; stroke: var(--diagram-node-bg); stroke-width: 3px; stroke-linejoin: round" textLength={Math.min(estWidth(label, 13), labelW)} lengthAdjust="spacingAndGlyphs">{label}</text>
				{/if}
			{/each}
		{:else if step.visual.kind === 'states'}
			{#each step.visual.edges as edge, ei (edge.from + '->' + edge.to + '-' + ei)}
				{@const fromPos = posById.get(edge.from)}
				{@const toPos = posById.get(edge.to)}
				{@const groupIndex = step.visual.edges.slice(0, ei).filter((e) => (e.from === edge.from && e.to === edge.to) || (e.from === edge.to && e.to === edge.from)).length}
				{@const curved = fromPos && toPos ? curvedEdgePath(fromPos, toPos, diagramCenter, groupIndex, positions, sizeById, edge.label) : null}
				{#if curved}
					<path d={curved.d} fill="none" stroke="var(--diagram-edge)" stroke-width="1.5" stroke-dasharray={edge.dashed ? '6 4' : undefined} marker-end="url(#stepwise-arrow)" />
					{#if edge.label}
						{@const label = truncateWidth(edge.label, curved.maxLabelW, 13)}
						<text x={curved.labelX} y={curved.labelY} text-anchor="middle" font-size="13" font-weight="600" fill="var(--diagram-edge)" style="paint-order: stroke; stroke: var(--diagram-node-bg); stroke-width: 3px; stroke-linejoin: round" textLength={Math.min(estWidth(label, 13), curved.maxLabelW)} lengthAdjust="spacingAndGlyphs">{label}</text>
					{/if}
				{/if}
			{/each}
		{:else}
			{#if step.visual.kind === 'memory'}
				{#each regions as region (region.region)}
					<rect x={region.x} y={region.y} width={region.w} height={region.h} rx="12" fill="none" stroke="var(--diagram-node-stroke)" stroke-width="1.5" stroke-dasharray="6 4" opacity="0.7" />
					<text x={region.x + 10} y={region.y + 18} font-size="12" font-weight="700" fill="var(--diagram-node-text)">{region.label}</text>
				{/each}
			{/if}
			{#each step.visual.edges as edge}
				{@const fromPos = posById.get(edge.from)}
				{@const toPos = posById.get(edge.to)}
				{@const geom = fromPos && toPos ? edgeGeometry(fromPos, toPos, positions, sizeById, edge.label) : null}
				{#if edge.from === edge.to && fromPos && toPos}
					{@const curved = curvedEdgePath(fromPos, toPos, diagramCenter, 0, positions, sizeById, edge.label)}
					<path d={curved.d} fill="none" stroke="var(--diagram-edge)" stroke-width="1.5" stroke-dasharray={edge.dashed ? '6 4' : undefined} marker-end="url(#stepwise-arrow)" />
					{#if edge.label}
						{@const label = truncateWidth(edge.label, curved.maxLabelW, 13)}
						<text x={curved.labelX} y={curved.labelY} text-anchor="middle" font-size="13" font-weight="600" fill="var(--diagram-edge)" style="paint-order: stroke; stroke: var(--diagram-node-bg); stroke-width: 3px; stroke-linejoin: round" textLength={Math.min(estWidth(label, 13), curved.maxLabelW)} lengthAdjust="spacingAndGlyphs">{label}</text>
					{/if}
				{:else if geom}
					<line x1={geom.x1} y1={geom.y1} x2={geom.x2} y2={geom.y2} stroke="var(--diagram-edge)" stroke-width="1.5" stroke-dasharray={edge.dashed ? '6 4' : undefined} marker-end="url(#stepwise-arrow)" />
					{#if edge.label}
						{@const label = truncateWidth(edge.label, geom.maxLabelW, 13)}
						<text x={geom.mx} y={geom.my} text-anchor="middle" font-size="13" font-weight="600" fill="var(--diagram-edge)" style="paint-order: stroke; stroke: var(--diagram-node-bg); stroke-width: 3px; stroke-linejoin: round" textLength={Math.min(estWidth(label, 13), geom.maxLabelW)} lengthAdjust="spacingAndGlyphs">{label}</text>
					{/if}
				{/if}
			{/each}
		{/if}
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
		disabled={zoom <= 50}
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
		class="min-h-11 min-w-40 flex-1 accent-primary focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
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

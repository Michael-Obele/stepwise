<script lang="ts">
	import type { LabelDiagramStep } from '#lib/content/types';
	import { Button } from '#lib/components/ui/button/index.js';
	import SayText from './SayText.svelte';
	import ShowAnswerGate from './ShowAnswerGate.svelte';
	import { computeNodeSizes, curvedEdgePath, edgeGeometry, estWidth, layoutPositions, memoryRegions, sequenceMessages, truncateWidth, wrapWidth } from './diagramLayout';
	import type { DiagramPos, DiagramSize } from './diagramLayout';
	let {
		step,
		selections,
		checked,
		revealed,
		skipped,
		showAnswerAvailable = false,
		examMode = false,
		onSelectionsChange,
		onCheck,
		onReveal
	}: {
		step: LabelDiagramStep;
		selections: Record<string, string>;
		checked: boolean;
		revealed: boolean;
		skipped: boolean;
		showAnswerAvailable?: boolean;
		examMode?: boolean;
		onSelectionsChange: (selections: Record<string, string>) => void;
		onCheck: () => void;
		onReveal: () => void;
	} = $props();

	let selectedLabel = $state<string | null>(null);
	let zoom = $state(100);
	let focusedKey = $state<string | null>(null);

	const answerSizeById = $derived(computeNodeSizes(step.visual.nodes));
	const sizeById = $derived.by(() => {
		const pool = [...step.visual.nodes.map((n) => n.label), ...(step.distractors ?? [])];
		const longestLines = pool.reduce((max, label) => Math.max(max, wrapWidth(label, 216, 14).length), 0);
		const sized = new Map<string, DiagramSize>();
		for (const [id, size] of answerSizeById) {
			const node = step.visual.nodes.find((n) => n.id === id);
			const need = longestLines * 17 + (node?.sub ? 17 : 0) + 24;
			sized.set(id, { ...size, h: Math.min(118, Math.max(size.h, need)) });
		}
		return sized;
	});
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

	function fnv1a(text: string): number {
		let hash = 0x811c9dc5;
		for (let i = 0; i < text.length; i++) {
			hash ^= text.charCodeAt(i);
			hash = Math.imul(hash, 0x01000193) >>> 0;
		}
		return hash;
	}
	const allLabels = $derived(
		[...step.visual.nodes.map((n) => n.label), ...(step.distractors ?? [])].sort(
			(a, b) => fnv1a(a + step.caption) - fnv1a(b + step.caption) || (a < b ? -1 : a > b ? 1 : 0)
		)
	);
	const placedSet = $derived(new Set(Object.values(selections)));
	const unplacedLabels = $derived(allLabels.filter((label) => !placedSet.has(label)));
	const allPlaced = $derived(step.visual.nodes.every((n) => selections[n.id] !== undefined && selections[n.id] !== ''));
	const correctCount = $derived(step.visual.nodes.filter((n) => selections[n.id] === n.label).length);
	const allCorrect = $derived(correctCount === step.visual.nodes.length);
	const locked = $derived(revealed || skipped);
	const checkedBoxClass = $derived(
		revealed
			? 'space-y-1 rounded-xl bg-neutral-100 p-3 text-sm text-neutral-800 dark:bg-pine-800 dark:text-neutral-200'
			: allCorrect
				? 'space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'
				: 'space-y-1 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-950 dark:border-red-800 dark:bg-red-950 dark:text-red-100'
	);
	const doneCorrect = $derived(!examMode && checked && allCorrect);
	const verdict = $derived(
		revealed
			? 'Revealed. ' + correctCount + ' of ' + step.visual.nodes.length + ' labels correct.'
			: skipped
				? 'Task skipped.'
				: checked
					? correctCount + ' of ' + step.visual.nodes.length + ' labels correct.'
					: ''
	);

	function centerY(pos: DiagramPos, index: number, totalLines: number): number {
		const blockTop = pos.y + pos.h / 2 - ((totalLines - 1) * 17) / 2;
		return blockTop + index * 17 + 4;
	}

	function activateNode(id: string) {
		if (locked) return;
		const next = { ...selections };
		if (selectedLabel) {
			for (const k of Object.keys(next)) if (next[k] === selectedLabel) delete next[k];
			next[id] = selectedLabel;
			selectedLabel = null;
		} else if (next[id]) {
			delete next[id];
		}
		onSelectionsChange(next);
	}

	function handleNodeKeydown(event: KeyboardEvent, id: string) {
		if (event.repeat) return;
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			activateNode(id);
		}
	}

	function reveal() {
		onSelectionsChange(Object.fromEntries(step.visual.nodes.map((n) => [n.id, n.label])));
		onReveal();
	}
</script>

<SayText text={step.say} class="mb-4 leading-relaxed" />
<p class="mb-3 font-medium">{step.question}</p>
<p class="mb-3 text-sm text-neutral-600 dark:text-neutral-400">{step.caption}</p>

<div class="min-w-0 overflow-x-auto rounded-xl border border-neutral-200 dark:border-pine-800 bg-white dark:bg-pine-900 p-2">
	<svg viewBox="0 0 {width} {totalHeight}" width={width} height={totalHeight} class="h-auto max-w-none" style={`width: ${zoom}%; min-width: ${Math.round((640 * zoom) / 100)}px`}>
		<defs>
			<marker id="stepwise-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
				<path d="M0,0 L8,4 L0,8 z" fill="var(--diagram-edge)"></path>
			</marker>
		</defs>
		{#if step.visual.kind === 'sequence' && seqData}
			{#each seqData.lifelines as lifeline, li (lifeline.x + '-' + li)}
				<line x1={lifeline.x} y1={lifeline.y1} x2={lifeline.x} y2={lifeline.y2} stroke="var(--diagram-edge)" stroke-width="1.5" stroke-dasharray="6 4" opacity="0.6" />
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
			{#each step.visual.edges as edge, ei (edge.from + '->' + edge.to + '-' + ei)}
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
		{#each positions as pos (pos.node.id)}
			{@const placed = selections[pos.node.id]}
			{@const showingLabel = revealed ? pos.node.label : placed}
			{@const isCorrect = showingLabel !== undefined && showingLabel !== '' && showingLabel === pos.node.label}
			{@const showCorrectStroke = !examMode && (checked || revealed) && isCorrect}
			{@const showWrong = !examMode && checked && placed !== undefined && placed !== '' && placed !== pos.node.label}
			{@const nodeStroke = showCorrectStroke ? '#059669' : showWrong ? '#dc2626' : selectedLabel && !locked ? 'var(--diagram-highlight)' : 'var(--diagram-node-stroke)'}
			{@const nodeStrokeWidth = showCorrectStroke || showWrong ? 3 : selectedLabel && !locked ? 2.5 : 1.5}
			{@const nodeSub = pos.node.sub ? truncateWidth(pos.node.sub, pos.w - 20, 12) : ''}
			{@const labelLines = showingLabel ? wrapWidth(showingLabel, pos.w - 20, 14) : []}
			{@const totalLines = showingLabel ? labelLines.length + (nodeSub ? 1 : 0) : 1 + (nodeSub ? 1 : 0)}
			<g
				role="button"
				tabindex={locked ? -1 : 0}
				class={locked ? undefined : 'cursor-pointer'}
				aria-pressed={placed !== undefined && placed !== ''}
				aria-disabled={locked || undefined}
				aria-label={locked ? `Box ${pos.node.id}: ${placed ? placed : 'empty'} (locked)` : placed ? `Box ${pos.node.id}: ${placed}. Activate to remove.` : `Box ${pos.node.id}: empty. Activate to place the selected label.`}
				onclick={() => activateNode(pos.node.id)}
				onkeydown={(event) => handleNodeKeydown(event, pos.node.id)}
				onfocus={() => (focusedKey = 'node:' + pos.node.id)}
				onblur={() => (focusedKey = null)}
			>
				<rect
					x={pos.x}
					y={pos.y}
					width={pos.w}
					height={pos.h}
					rx="8"
					fill={showCorrectStroke ? 'var(--diagram-highlight-bg)' : 'var(--diagram-node-bg)'}
					stroke={nodeStroke}
					stroke-width={nodeStrokeWidth}
					class="motion-safe:transition-[fill,stroke,stroke-width] motion-safe:duration-200"
				></rect>
				{#if focusedKey === 'node:' + pos.node.id}
					<rect x={pos.x - 4} y={pos.y - 4} width={pos.w + 8} height={pos.h + 8} rx="10" fill="none" stroke="var(--diagram-highlight)" stroke-width="3" stroke-dasharray="5 4" pointer-events="none" />
				{/if}
				{#if showingLabel}
					{#each labelLines as line, li (line + '-' + li)}
						<text x={pos.x + pos.w / 2} y={centerY(pos, li, totalLines)} text-anchor="middle" font-size="14" font-weight={showCorrectStroke ? '700' : '400'} fill="var(--diagram-node-text)" textLength={Math.min(estWidth(line, 14), pos.w - 20)} lengthAdjust="spacingAndGlyphs">{line}</text>
					{/each}
					{#if nodeSub}
						<text x={pos.x + pos.w / 2} y={centerY(pos, labelLines.length, totalLines)} text-anchor="middle" font-size="12" font-style="italic" fill="var(--diagram-node-text)" textLength={Math.min(estWidth(nodeSub, 12), pos.w - 20)} lengthAdjust="spacingAndGlyphs">{nodeSub}</text>
					{/if}
				{:else}
					<text x={pos.x + pos.w / 2} y={centerY(pos, 0, totalLines)} text-anchor="middle" font-size="20" font-weight="700" fill="var(--diagram-node-text)">?</text>
					{#if nodeSub}
						<text x={pos.x + pos.w / 2} y={centerY(pos, 1, totalLines)} text-anchor="middle" font-size="12" font-style="italic" fill="var(--diagram-node-text)" textLength={Math.min(estWidth(nodeSub, 12), pos.w - 20)} lengthAdjust="spacingAndGlyphs">{nodeSub}</text>
					{/if}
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

<div aria-label="Labels" class="mt-3">
	<p class="font-medium">Labels</p>
	{#if unplacedLabels.length > 0}
		<div class="mt-2 flex flex-wrap items-center gap-2">
			{#each unplacedLabels as label (label)}
				<Button
					variant="outline"
					type="button"
					disabled={locked}
					aria-pressed={selectedLabel === label}
					onclick={() => (selectedLabel = selectedLabel === label ? null : label)}
					class="inline-flex min-h-11 items-center rounded-md border border-neutral-300 dark:border-input bg-white dark:bg-pine-800 dark:text-neutral-100 px-4 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
				>{label}</Button>
			{/each}
		</div>
	{/if}
</div>

<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
	{#if verdict && !examMode}<p class="mb-2 text-sm font-medium">{verdict}</p>{/if}
	{#if !examMode && (checked || revealed)}
		<ul class={checkedBoxClass}>
			{#each step.visual.nodes as node (node.id)}
				{#if selections[node.id] === node.label}
					<li><span class="font-semibold text-emerald-600 dark:text-emerald-400" aria-hidden="true">✓</span> {node.label}: correct.</li>
				{:else if selections[node.id] === undefined || selections[node.id] === ''}
					<li><span class="font-semibold text-red-500 dark:text-red-400" aria-hidden="true">!</span> {node.label}: not answered yet. Place a label on this box.</li>
				{:else}
					<li><span class="font-semibold text-red-500 dark:text-red-400" aria-hidden="true">!</span> {node.label}: not yet — you placed "{selections[node.id]}".</li>
				{/if}
			{/each}
			{#if allCorrect || revealed}
				<li class="font-medium"><SayText text={step.why} allowLinks /></li>
			{/if}
		</ul>
	{:else if skipped && !examMode}
		<div class="rounded-xl bg-neutral-100 p-3 text-sm text-neutral-800 dark:bg-pine-800 dark:text-neutral-200">Task skipped. <SayText text={step.why} allowLinks /></div>
	{/if}
</div>

<div class="mt-4 flex flex-wrap gap-2">
	{#if !locked && !doneCorrect}
		<Button variant="default"
			type="button"
			data-primary-action="check"
			disabled={!allPlaced}
			aria-describedby={!allPlaced ? 'labeldiagram-check-hint' : undefined}
			onclick={onCheck}
			class="rounded-md px-4 py-2 min-h-11 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
		>Check</Button>
		{#if !allPlaced}<p id="labeldiagram-check-hint" class="self-center text-xs text-neutral-600 dark:text-neutral-400">Place a label on every box first.</p>{/if}
	{/if}
</div>

<ShowAnswerGate visible={showAnswerAvailable && !examMode && !locked && !doneCorrect} onShowAnswer={reveal} />

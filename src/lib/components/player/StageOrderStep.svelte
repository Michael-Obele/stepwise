<script lang="ts">
	import type { StageOrderStep } from '#lib/content/types';
	import { Button } from '#lib/components/ui/button/index.js';
	import SayText from './SayText.svelte';
	import ShowAnswerGate from './ShowAnswerGate.svelte';
	import { computeNodeSizes, curvedEdgePath, edgeGeometry, estWidth, layoutPositions, memoryRegions, sequenceMessages, truncateWidth, wrapWidth } from './diagramLayout';
	import type { DiagramPos } from './diagramLayout';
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
		step: StageOrderStep;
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

	let zoom = $state(100);
	let focusedKey = $state<string | null>(null);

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

	const nodeIds = $derived(new Set(step.visual.nodes.map((n) => n.id)));
	const solutionIndexById = $derived(new Map(step.solutionOrder.map((id, idx) => [id, idx + 1])));
	const sequence = $derived(
		Object.entries(selections)
			.filter(([id, v]) => nodeIds.has(id) && v !== '' && Number.isFinite(Number(v)))
			.sort((a, b) => Number(a[1]) - Number(b[1]))
			.map(([id]) => id)
	);
	const allPlaced = $derived(sequence.length === step.visual.nodes.length);
	const correctCount = $derived(
		step.visual.nodes.filter((n) => sequence.indexOf(n.id) + 1 === solutionIndexById.get(n.id)).length
	);
	const allCorrect = $derived(correctCount === step.visual.nodes.length && allPlaced);
	const locked = $derived(revealed || skipped);
	const doneCorrect = $derived(!examMode && checked && allCorrect);
	const verdict = $derived(
		revealed
			? 'Revealed. ' + correctCount + ' of ' + step.visual.nodes.length + ' in the correct position.'
			: skipped
				? 'Task skipped.'
				: checked
					? correctCount + ' of ' + step.visual.nodes.length + ' in the correct position.'
					: ''
	);
	const checkedBoxClass = $derived(
		revealed
			? 'space-y-1 rounded-xl bg-neutral-100 p-3 text-sm text-neutral-800 dark:bg-pine-800 dark:text-neutral-200'
			: allCorrect
				? 'space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'
				: 'space-y-1 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-950 dark:border-red-800 dark:bg-red-950 dark:text-red-100'
	);

	function positionOf(id: string): number | null {
		const idx = sequence.indexOf(id);
		return idx >= 0 ? idx + 1 : null;
	}

	function toggleNode(id: string) {
		if (locked) return;
		const remaining = positionOf(id) === null ? [...sequence, id] : sequence.filter((x) => x !== id);
		onSelectionsChange(Object.fromEntries(remaining.map((x, idx) => [x, String(idx + 1)])));
	}

	function handleNodeKeydown(event: KeyboardEvent, id: string) {
		if (event.repeat) return;
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			toggleNode(id);
		}
	}

	function centerY(pos: DiagramPos, index: number, totalLines: number): number {
		const blockTop = pos.y + pos.h / 2 - ((totalLines - 1) * 17) / 2;
		return blockTop + index * 17 + 4;
	}

	function reveal() {
		onSelectionsChange(Object.fromEntries(step.solutionOrder.map((id, idx) => [id, String(idx + 1)])));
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
			{@const learnerPos = positionOf(pos.node.id)}
			{@const isPlaced = learnerPos !== null}
			{@const inCorrectPosition = isPlaced && learnerPos === solutionIndexById.get(pos.node.id)}
			{@const showCorrect = !examMode && (checked || revealed) && inCorrectPosition}
			{@const showWrong = !examMode && checked && isPlaced && !inCorrectPosition}
			{@const nodeStroke = showCorrect ? '#059669' : showWrong ? '#dc2626' : isPlaced ? 'var(--diagram-highlight)' : 'var(--diagram-node-stroke)'}
			{@const nodeStrokeWidth = showCorrect || showWrong ? 3 : isPlaced ? 2.5 : 1.5}
			{@const nodeFill = showCorrect ? 'var(--diagram-highlight-bg)' : 'var(--diagram-node-bg)'}
			{@const size = sizeById.get(pos.node.id)}
			{@const lines = size?.lines ?? wrapWidth(pos.node.label, 216, 14)}
			{@const sub = size?.sub ?? (pos.node.sub ? truncateWidth(pos.node.sub, 216, 12) : '')}
			{@const total = lines.length + (sub ? 1 : 0)}
			{@const ariaText = locked ? `Box ${pos.node.id}: ${pos.node.label}${isPlaced ? `, step ${learnerPos}` : ''} (locked)` : isPlaced ? `Box ${pos.node.id}: ${pos.node.label}, step ${learnerPos}. Activate to remove.` : `Box ${pos.node.id}: ${pos.node.label}. Activate to place it next.`}
			<g
				role="button"
				tabindex={locked ? -1 : 0}
				class={locked ? undefined : 'cursor-pointer'}
				aria-pressed={isPlaced}
				aria-disabled={locked || undefined}
				aria-label={ariaText}
				onclick={() => toggleNode(pos.node.id)}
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
					fill={nodeFill}
					stroke={nodeStroke}
					stroke-width={nodeStrokeWidth}
					class="motion-safe:transition-[fill,stroke,stroke-width] motion-safe:duration-200"
				></rect>
				{#if focusedKey === 'node:' + pos.node.id}
					<rect x={pos.x - 4} y={pos.y - 4} width={pos.w + 8} height={pos.h + 8} rx="10" fill="none" stroke="var(--diagram-highlight)" stroke-width="3" stroke-dasharray="5 4" pointer-events="none" />
				{/if}
				{#each lines as line, li (line + '-' + li)}
					<text x={pos.x + pos.w / 2} y={centerY(pos, li, total)} text-anchor="middle" font-size="14" font-weight={showCorrect ? '700' : '400'} fill="var(--diagram-node-text)" textLength={Math.min(estWidth(line, 14), pos.w - 20)} lengthAdjust="spacingAndGlyphs">{line}</text>
				{/each}
				{#if sub}
					<text x={pos.x + pos.w / 2} y={centerY(pos, lines.length, total)} text-anchor="middle" font-size="12" font-style="italic" fill="var(--diagram-node-text)" textLength={Math.min(estWidth(sub, 12), pos.w - 20)} lengthAdjust="spacingAndGlyphs">{sub}</text>
				{/if}
				{#if isPlaced}
					<g>
						<circle cx={pos.x + pos.w - 2} cy={pos.y + 2} r="11" fill="var(--diagram-badge-bg)" stroke="var(--diagram-node-bg)" stroke-width="2"></circle>
						<text x={pos.x + pos.w - 2} y={pos.y + 7} text-anchor="middle" font-size="12" font-weight="700" fill="#ffffff">{learnerPos}</text>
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

<div aria-live="polite" aria-atomic="true" class="mt-3 min-h-6">
	{#if verdict && !examMode}<p class="mb-2 text-sm font-medium">{verdict}</p>{/if}
	{#if !examMode && (checked || revealed)}
		<ul class={checkedBoxClass}>
			{#each step.solutionOrder as nodeId, idx (nodeId)}
				{@const label = step.visual.nodes.find((n) => n.id === nodeId)?.label ?? nodeId}
				{@const learnerPos = positionOf(nodeId)}
				{#if learnerPos === idx + 1}
					<li><span class="font-semibold text-emerald-600 dark:text-emerald-400" aria-hidden="true">✓</span> Step {idx + 1}: {label}: correct.</li>
				{:else}
					<li><span class="font-semibold text-red-500 dark:text-red-400" aria-hidden="true">!</span> Step {idx + 1}: {label}: not yet — you placed it {learnerPos ?? 'nowhere'}.</li>
				{/if}
			{/each}
			{#if allCorrect || revealed}
				<li class="font-medium"><SayText text={step.why} allowLinks /></li>
			{/if}
		</ul>
	{:else if !examMode && skipped}
		<div class="rounded-xl bg-neutral-100 p-3 text-sm text-neutral-800 dark:bg-pine-800 dark:text-neutral-200"><SayText text={step.why} allowLinks /></div>
	{/if}
</div>

<div class="mt-4 flex flex-wrap gap-2">
	{#if !locked && !doneCorrect}
		<Button variant="default"
			type="button"
			data-primary-action="check"
			disabled={!allPlaced}
			aria-describedby={!allPlaced ? 'stageorder-check-hint' : undefined}
			onclick={onCheck}
			class="rounded-md px-4 py-2 min-h-11 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
		>Check</Button>
		{#if !allPlaced}<p id="stageorder-check-hint" class="self-center text-xs text-neutral-600 dark:text-neutral-400">Tap every box in order first.</p>{/if}
	{/if}
</div>

<ShowAnswerGate visible={showAnswerAvailable && !examMode && !locked && !doneCorrect} onShowAnswer={reveal} />

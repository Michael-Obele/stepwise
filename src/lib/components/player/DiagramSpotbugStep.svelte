<script lang="ts">
	import type { DiagramSpotbugStep } from '#lib/content/types';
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
		step: DiagramSpotbugStep;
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

	let focusedKey = $state<string | null>(null);
	const picked = $derived(selections['flaw'] ?? '');
	const correctPick = $derived(step.flaw.nodeId ?? step.flaw.from + '->' + step.flaw.to);
	const locked = $derived(revealed || skipped);
	const isCorrect = $derived(picked !== '' && picked === correctPick);
	const doneCorrect = $derived(!examMode && checked && isCorrect);
	const verdict = $derived(
		revealed
			? 'Revealed.'
			: skipped
				? 'Task skipped.'
				: checked
					? isCorrect
						? 'Correct.'
						: 'Not quite.'
					: ''
	);
	const correctBoxClass =
		'rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100';
	const wrongBoxClass =
		'rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-950 dark:border-red-800 dark:bg-red-950 dark:text-red-100';
	const skippedBoxClass =
		'rounded-xl bg-neutral-100 p-3 text-sm text-neutral-800 dark:bg-pine-800 dark:text-neutral-200';

	function pick(value: string) {
		if (locked) return;
		onSelectionsChange({ ...selections, flaw: value });
	}

	function handlePickKeydown(event: KeyboardEvent, value: string) {
		if (event.repeat) return;
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			pick(value);
		}
	}

	const answerVisible = $derived(!examMode && (checked || revealed));

	function edgeStroke(key: string): string {
		if (answerVisible && key === correctPick) return '#059669';
		if (answerVisible && checked && key === picked && key !== correctPick) return '#dc2626';
		if (key === picked && picked !== '') return 'var(--diagram-highlight)';
		return 'var(--diagram-edge)';
	}

	function edgeStrokeWidth(key: string): number {
		if (answerVisible && key === correctPick) return 3.5;
		if (answerVisible && checked && key === picked && key !== correctPick) return 3.5;
		if (key === picked && picked !== '') return 3;
		return 1.5;
	}

	function centerY(pos: DiagramPos, index: number, totalLines: number): number {
		const blockTop = pos.y + pos.h / 2 - ((totalLines - 1) * 17) / 2;
		return blockTop + index * 17 + 4;
	}

	function reveal() {
		onSelectionsChange({ ...selections, flaw: correctPick });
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
				{@const edgeKey = msg.edge.from + '->' + msg.edge.to}
				{#if msg.self}
					<path d={`M ${msg.x1} ${msg.y} h 26 v 20 h -26`} fill="none" stroke={edgeStroke(edgeKey)} stroke-width={edgeStrokeWidth(edgeKey)} stroke-dasharray={msg.edge.dashed ? '6 4' : undefined} marker-end="url(#stepwise-arrow)" />
				{:else}
					<line x1={msg.x1} y1={msg.y} x2={msg.x2} y2={msg.y} stroke={edgeStroke(edgeKey)} stroke-width={edgeStrokeWidth(edgeKey)} stroke-dasharray={msg.edge.dashed ? '6 4' : undefined} marker-end="url(#stepwise-arrow)" />
				{/if}
				{#if msg.edge.label}
					{@const labelW = msg.self ? 52 : Math.min(estWidth(msg.edge.label, 13), 260)}
					{@const label = truncateWidth(msg.edge.label, labelW, 13)}
					<text x={msg.labelX} y={msg.labelY} text-anchor="middle" font-size="13" font-weight="600" fill="var(--diagram-edge)" style="paint-order: stroke; stroke: var(--diagram-node-bg); stroke-width: 3px; stroke-linejoin: round" textLength={Math.min(estWidth(label, 13), labelW)} lengthAdjust="spacingAndGlyphs">{label}</text>
				{/if}
			{/each}
			{#each seqData.messages as msg, mi (msg.edge.from + '->' + msg.edge.to + '-' + mi)}
				{@const edgeKey = msg.edge.from + '->' + msg.edge.to}
				{#if focusedKey === 'edge:' + edgeKey}
					{#if msg.self}
						<path d={`M ${msg.x1} ${msg.y} h 26 v 20 h -26`} fill="none" stroke="var(--diagram-highlight)" stroke-width="5" stroke-dasharray="5 4" opacity="0.9" pointer-events="none" />
					{:else}
						<line x1={msg.x1} y1={msg.y} x2={msg.x2} y2={msg.y} stroke="var(--diagram-highlight)" stroke-width="5" stroke-dasharray="5 4" opacity="0.9" pointer-events="none" />
					{/if}
				{/if}
				{#if msg.self}
					<path
						d={`M ${msg.x1} ${msg.y} h 26 v 20 h -26`}
						fill="none"
						stroke="transparent"
						stroke-width="16"
						style="pointer-events: stroke; cursor: pointer"
						role="button"
						tabindex={locked ? -1 : 0}
						aria-label={`Arrow from ${msg.edge.from} to ${msg.edge.to}${locked ? ' (locked)' : ''}`}
						aria-pressed={picked === edgeKey}
						aria-disabled={locked || undefined}
						onfocus={() => (focusedKey = 'edge:' + edgeKey)}
						onblur={() => (focusedKey = null)}
						onclick={() => pick(edgeKey)}
						onkeydown={(event) => handlePickKeydown(event, edgeKey)}
					/>
				{:else}
					<line
						x1={msg.x1}
						y1={msg.y}
						x2={msg.x2}
						y2={msg.y}
						stroke="transparent"
						stroke-width="16"
						style="pointer-events: stroke; cursor: pointer"
						role="button"
						tabindex={locked ? -1 : 0}
						aria-label={`Arrow from ${msg.edge.from} to ${msg.edge.to}${locked ? ' (locked)' : ''}`}
						aria-pressed={picked === edgeKey}
						aria-disabled={locked || undefined}
						onfocus={() => (focusedKey = 'edge:' + edgeKey)}
						onblur={() => (focusedKey = null)}
						onclick={() => pick(edgeKey)}
						onkeydown={(event) => handlePickKeydown(event, edgeKey)}
					/>
				{/if}
			{/each}
		{:else if step.visual.kind === 'states'}
			{#each step.visual.edges as edge, ei (edge.from + '->' + edge.to + '-' + ei)}
				{@const fromPos = posById.get(edge.from)}
				{@const toPos = posById.get(edge.to)}
				{@const groupIndex = step.visual.edges.slice(0, ei).filter((e) => (e.from === edge.from && e.to === edge.to) || (e.from === edge.to && e.to === edge.from)).length}
				{@const curved = fromPos && toPos ? curvedEdgePath(fromPos, toPos, diagramCenter, groupIndex, positions, sizeById, edge.label) : null}
				{@const edgeKey = edge.from + '->' + edge.to}
				{#if curved}
					<path d={curved.d} fill="none" stroke={edgeStroke(edgeKey)} stroke-width={edgeStrokeWidth(edgeKey)} stroke-dasharray={edge.dashed ? '6 4' : undefined} marker-end="url(#stepwise-arrow)" />
					{#if edge.label}
						{@const label = truncateWidth(edge.label, curved.maxLabelW, 13)}
						<text x={curved.labelX} y={curved.labelY} text-anchor="middle" font-size="13" font-weight="600" fill="var(--diagram-edge)" style="paint-order: stroke; stroke: var(--diagram-node-bg); stroke-width: 3px; stroke-linejoin: round" textLength={Math.min(estWidth(label, 13), curved.maxLabelW)} lengthAdjust="spacingAndGlyphs">{label}</text>
					{/if}
					{#if focusedKey === 'edge:' + edgeKey}
						<path d={curved.d} fill="none" stroke="var(--diagram-highlight)" stroke-width="5" stroke-dasharray="5 4" opacity="0.9" pointer-events="none" />
					{/if}
					<path
						d={curved.d}
						fill="none"
						stroke="transparent"
						stroke-width="16"
						style="pointer-events: stroke; cursor: pointer"
						role="button"
						tabindex={locked ? -1 : 0}
						aria-label={`Arrow from ${edge.from} to ${edge.to}${locked ? ' (locked)' : ''}`}
						aria-pressed={picked === edgeKey}
						aria-disabled={locked || undefined}
						onfocus={() => (focusedKey = 'edge:' + edgeKey)}
						onblur={() => (focusedKey = null)}
						onclick={() => pick(edgeKey)}
						onkeydown={(event) => handlePickKeydown(event, edgeKey)}
					/>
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
				{@const edgeKey = edge.from + '->' + edge.to}
				{#if edge.from === edge.to && fromPos && toPos}
					{@const curved = curvedEdgePath(fromPos, toPos, diagramCenter, 0, positions, sizeById, edge.label)}
					<path d={curved.d} fill="none" stroke={edgeStroke(edgeKey)} stroke-width={edgeStrokeWidth(edgeKey)} stroke-dasharray={edge.dashed ? '6 4' : undefined} marker-end="url(#stepwise-arrow)" />
					{#if edge.label}
						{@const label = truncateWidth(edge.label, curved.maxLabelW, 13)}
						<text x={curved.labelX} y={curved.labelY} text-anchor="middle" font-size="13" font-weight="600" fill="var(--diagram-edge)" style="paint-order: stroke; stroke: var(--diagram-node-bg); stroke-width: 3px; stroke-linejoin: round" textLength={Math.min(estWidth(label, 13), curved.maxLabelW)} lengthAdjust="spacingAndGlyphs">{label}</text>
					{/if}
					{#if focusedKey === 'edge:' + edgeKey}
						<path d={curved.d} fill="none" stroke="var(--diagram-highlight)" stroke-width="5" stroke-dasharray="5 4" opacity="0.9" pointer-events="none" />
					{/if}
					<path
						d={curved.d}
						fill="none"
						stroke="transparent"
						stroke-width="16"
						style="pointer-events: stroke; cursor: pointer"
						role="button"
						tabindex={locked ? -1 : 0}
						aria-label={`Arrow from ${edge.from} to ${edge.to}${locked ? ' (locked)' : ''}`}
						aria-pressed={picked === edgeKey}
						aria-disabled={locked || undefined}
						onfocus={() => (focusedKey = 'edge:' + edgeKey)}
						onblur={() => (focusedKey = null)}
						onclick={() => pick(edgeKey)}
						onkeydown={(event) => handlePickKeydown(event, edgeKey)}
					/>
				{:else if geom}
					<line x1={geom.x1} y1={geom.y1} x2={geom.x2} y2={geom.y2} stroke={edgeStroke(edgeKey)} stroke-width={edgeStrokeWidth(edgeKey)} stroke-dasharray={edge.dashed ? '6 4' : undefined} marker-end="url(#stepwise-arrow)" />
					{#if edge.label}
						{@const label = truncateWidth(edge.label, geom.maxLabelW, 13)}
						<text x={geom.mx} y={geom.my} text-anchor="middle" font-size="13" font-weight="600" fill="var(--diagram-edge)" style="paint-order: stroke; stroke: var(--diagram-node-bg); stroke-width: 3px; stroke-linejoin: round" textLength={Math.min(estWidth(label, 13), geom.maxLabelW)} lengthAdjust="spacingAndGlyphs">{label}</text>
					{/if}
					{#if focusedKey === 'edge:' + edgeKey}
						<line x1={geom.x1} y1={geom.y1} x2={geom.x2} y2={geom.y2} stroke="var(--diagram-highlight)" stroke-width="5" stroke-dasharray="5 4" opacity="0.9" pointer-events="none" />
					{/if}
					<line
						x1={geom.x1}
						y1={geom.y1}
						x2={geom.x2}
						y2={geom.y2}
						stroke="transparent"
						stroke-width="16"
						style="pointer-events: stroke; cursor: pointer"
						role="button"
						tabindex={locked ? -1 : 0}
						aria-label={`Arrow from ${edge.from} to ${edge.to}${locked ? ' (locked)' : ''}`}
						aria-pressed={picked === edgeKey}
						aria-disabled={locked || undefined}
						onfocus={() => (focusedKey = 'edge:' + edgeKey)}
						onblur={() => (focusedKey = null)}
						onclick={() => pick(edgeKey)}
						onkeydown={(event) => handlePickKeydown(event, edgeKey)}
					/>
				{/if}
			{/each}
		{/if}
		{#each positions as pos (pos.node.id)}
			{@const isTarget = pos.node.id === correctPick}
			{@const isPicked = picked === pos.node.id}
			{@const showCorrect = answerVisible && isTarget}
			{@const showWrong = answerVisible && checked && isPicked && !isTarget}
			{@const nodeStroke = showCorrect ? '#059669' : showWrong ? '#dc2626' : isPicked ? 'var(--diagram-highlight)' : 'var(--diagram-node-stroke)'}
			{@const nodeStrokeWidth = showCorrect || showWrong ? 3 : isPicked ? 3 : 1.5}
			{@const nodeFill = showCorrect ? 'var(--diagram-highlight-bg)' : 'var(--diagram-node-bg)'}
			{@const size = sizeById.get(pos.node.id)}
			{@const lines = size?.lines ?? wrapWidth(pos.node.label, 216, 14)}
			{@const sub = size?.sub ?? (pos.node.sub ? truncateWidth(pos.node.sub, 216, 12) : '')}
			{@const total = lines.length + (sub ? 1 : 0)}
			{@const stateSuffix = answerVisible ? (isTarget ? ', correct' : isPicked ? ', not the flaw' : '') : ''}
			<g
				role="button"
				tabindex={locked ? -1 : 0}
				class={locked ? undefined : 'cursor-pointer'}
				aria-pressed={isPicked}
				aria-disabled={locked || undefined}
				aria-label={`Box ${pos.node.id}: ${pos.node.label}${stateSuffix}${locked ? ' (locked)' : ''}`}
				onclick={() => pick(pos.node.id)}
				onkeydown={(event) => handlePickKeydown(event, pos.node.id)}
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
			</g>
		{/each}
	</svg>
</div>

{#if step.hint && !checked && !revealed && !skipped}
	<p class="mt-2 text-sm text-neutral-600 dark:text-neutral-400">Hint: {step.hint}</p>
{/if}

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
		{#if isCorrect}
			<div class={correctBoxClass}><SayText text={step.whyChosen} allowLinks /></div>
		{:else}
			<div class={wrongBoxClass}><SayText text={step.whyOthers[0] ?? ''} allowLinks /></div>
		{/if}
	{:else if !examMode && skipped}
		<div class={skippedBoxClass}><SayText text={step.whyChosen} allowLinks /></div>
	{/if}
</div>

<div class="mt-4 flex flex-wrap gap-2">
	{#if !locked && !doneCorrect}
		<Button variant="default"
			type="button"
			data-primary-action="check"
			disabled={picked === ''}
			aria-describedby={picked === '' ? 'diagramspotbug-check-hint' : undefined}
			onclick={onCheck}
			class="rounded-md px-4 py-2 min-h-11 font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
		>Check</Button>
		{#if picked === ''}<p id="diagramspotbug-check-hint" class="self-center text-xs text-neutral-600 dark:text-neutral-400">Click the flawed box or arrow first.</p>{/if}
	{/if}
</div>

<ShowAnswerGate visible={showAnswerAvailable && !examMode && !locked && !doneCorrect} onShowAnswer={reveal} />

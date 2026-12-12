<script lang="ts">
	import type { DiagramStep } from '../../content/types';
	let { step, stage }: { step: DiagramStep; stage: number } = $props();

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
		step.caption + ' Highlighted: ' + (highlightedLabels.length > 0 ? highlightedLabels.join(', ') : 'none') + '.'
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

<p class="mb-4 leading-relaxed">{step.say}</p>

<p aria-live="polite" aria-atomic="true" class="mb-2 font-medium">{summary}</p>

<div class="min-w-0 overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-2">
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

{#if stage < step.visual.highlights.length}
	<p class="mt-2 text-xs text-neutral-500 dark:text-neutral-400">Press Next to advance the highlight.</p>
{/if}

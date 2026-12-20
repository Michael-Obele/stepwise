import type { DiagramVisual } from '#lib/content/types';

export type DiagramNode = DiagramVisual['nodes'][number];
export type DiagramSize = { lines: string[]; sub: string; w: number; h: number };
export type DiagramPos = { node: DiagramNode; x: number; y: number; w: number; h: number };
export type DiagramEdgeGeom = { x1: number; y1: number; x2: number; y2: number; mx: number; my: number; maxLabelW: number };
export type DiagramEdge = DiagramVisual['edges'][number];
export type SequenceMessage = { edge: DiagramEdge; x1: number; x2: number; y: number; labelX: number; labelY: number; self: boolean };
export type SequenceLayout = { messages: SequenceMessage[]; lifelines: { x: number; y1: number; y2: number }[]; height: number };
export type CurvedEdge = { d: string; labelX: number; labelY: number; maxLabelW: number };
export type MemoryRegion = { region: 'stack' | 'heap'; label: 'Stack' | 'Heap'; x: number; y: number; w: number; h: number };

const GAPX = 32;
const GAPY = 24;

export function estWidth(text: string, fontSize: number): number {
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

export function truncateWidth(text: string, maxW: number, fontSize: number): string {
	if (estWidth(text, fontSize) <= maxW) return text;
	let prefix = '';
	for (const ch of text) {
		if (estWidth(prefix + ch + '…', fontSize) > maxW) break;
		prefix += ch;
	}
	return prefix + '…';
}

export function wrapWidth(text: string, maxW: number, fontSize: number): string[] {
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

export function computeNodeSizes(nodes: DiagramNode[]): Map<string, DiagramSize> {
	const sizes = new Map<string, DiagramSize>();
	for (const node of nodes) {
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
}

export function layoutPositions(visual: DiagramVisual, sizes: Map<string, DiagramSize>): DiagramPos[] {
	const kind = visual.kind;
	const nodes = visual.nodes;
	const cellW = nodes.reduce((max, node) => Math.max(max, sizes.get(node.id)?.w ?? 168), 168);
	const cellH = nodes.reduce((max, node) => Math.max(max, sizes.get(node.id)?.h ?? 64), 64);
	function sized(node: DiagramNode, x: number, y: number): DiagramPos {
		const size = sizes.get(node.id);
		return { node, x, y, w: size?.w ?? 168, h: size?.h ?? 64 };
	}
	if (kind === 'tree') {
		const byId = new Map(nodes.map((n) => [n.id, n]));
		const children = new Map<string, string[]>();
		const hasIncoming = new Set<string>();
		for (const edge of visual.edges) {
			if (!byId.has(edge.from) || !byId.has(edge.to)) continue;
			hasIncoming.add(edge.to);
			const list = children.get(edge.from) ?? [];
			list.push(edge.to);
			children.set(edge.from, list);
		}
		function subtreeWidth(id: string, seen: Set<string>): number {
			if (seen.has(id)) return 0;
			const nextSeen = new Set(seen);
			nextSeen.add(id);
			const kids = children.get(id) ?? [];
			const nodeW = sizes.get(id)?.w ?? 168;
			if (kids.length === 0) return nodeW;
			let sum = 0;
			for (const kid of kids) sum += subtreeWidth(kid, nextSeen);
			return Math.max(nodeW, sum + GAPX * (kids.length - 1));
		}
		const placed = new Map<string, DiagramPos>();
		function place(id: string, subtreeX: number, depth: number, seen: Set<string>): void {
			if (placed.has(id)) return;
			const node = byId.get(id);
			if (!node) return;
			const size = sizes.get(id);
			const w = size?.w ?? 168;
			const sw = subtreeWidth(id, seen);
			placed.set(id, { node, x: subtreeX + (sw - w) / 2, y: 8 + depth * (cellH + GAPY), w, h: size?.h ?? 64 });
			const kidSeen = new Set(seen);
			kidSeen.add(id);
			let cx = subtreeX;
			for (const kid of children.get(id) ?? []) {
				const kw = subtreeWidth(kid, kidSeen);
				place(kid, cx, depth + 1, kidSeen);
				cx += kw + GAPX;
			}
		}
		let roots = nodes.filter((n) => !hasIncoming.has(n.id));
		if (roots.length === 0) roots = [...nodes];
		let cursor = 8;
		for (const root of roots) {
			if (placed.has(root.id)) continue;
			place(root.id, cursor, 0, new Set());
			cursor += subtreeWidth(root.id, new Set()) + GAPX;
		}
		for (const node of nodes) {
			if (placed.has(node.id)) continue;
			place(node.id, cursor, 0, new Set());
			cursor += subtreeWidth(node.id, new Set()) + GAPX;
		}
		return nodes.flatMap((n) => {
			const p = placed.get(n.id);
			return p ? [p] : [];
		});
	}
	if (kind === 'grid') {
		const cols = Math.max(1, Math.min(nodes.length, visual.cols ?? Math.max(1, Math.ceil(Math.sqrt(nodes.length)))));
		return nodes.map((node, i) => sized(node, 8 + (i % cols) * (cellW + 10), 8 + Math.floor(i / cols) * (cellH + 10)));
	}
	if (kind === 'callstack') {
		const n = nodes.length;
		return nodes.map((node, i) => sized(node, 8, 8 + (n - 1 - i) * (cellH + GAPY)));
	}
	if (kind === 'boxes') {
		const cols = Math.max(1, Math.ceil(Math.sqrt(nodes.length)));
		return nodes.map((node, i) =>
			sized(node, 8 + (i % cols) * (cellW + GAPX), 8 + Math.floor(i / cols) * (cellH + GAPY))
		);
	}
	if (kind === 'states') {
		const cols = Math.max(1, Math.ceil(Math.sqrt(nodes.length)));
		return nodes.map((node, i) =>
			sized(node, 8 + (i % cols) * (cellW + GAPX), 48 + Math.floor(i / cols) * (cellH + GAPY))
		);
	}
	if (kind === 'stack') {
		return nodes.map((node, i) => sized(node, 8, 8 + i * (cellH + GAPY)));
	}
	if (kind === 'sequence') {
		return nodes.map((node, i) => sized(node, 8 + i * (cellW + GAPX), 8));
	}
	if (kind === 'memory') {
		const stackNodes = nodes.filter((node) => node.region === 'stack');
		const heapNodes = nodes.filter((node) => node.region !== 'stack');
		const stackColW = stackNodes.reduce((max, node) => Math.max(max, sizes.get(node.id)?.w ?? 168), 0);
		const heapStartX = stackNodes.length > 0 ? 20 + stackColW + GAPX * 2 : 20;
		const heapCols = Math.max(1, Math.ceil(Math.sqrt(heapNodes.length)));
		const placed = new Map<string, DiagramPos>();
		stackNodes.forEach((node, i) => {
			placed.set(node.id, sized(node, 20, 34 + i * (cellH + GAPY)));
		});
		heapNodes.forEach((node, i) => {
			placed.set(node.id, sized(node, heapStartX + (i % heapCols) * (cellW + GAPX), 34 + Math.floor(i / heapCols) * (cellH + GAPY)));
		});
		return nodes.flatMap((node) => {
			const p = placed.get(node.id);
			return p ? [p] : [];
		});
	}
	if (kind === 'timeline') {
		return nodes.map((node, i) => sized(node, 8 + i * (cellW + GAPX), 8));
	}
	// flow: longest-path columns
	const depth = new Map<string, number>(nodes.map((n) => [n.id, 0]));
	for (let iter = 0; iter < nodes.length + 1; iter++) {
		for (const edge of visual.edges) {
			const fromDepth = depth.get(edge.from) ?? 0;
			const toDepth = depth.get(edge.to) ?? 0;
			if (toDepth < fromDepth + 1) depth.set(edge.to, fromDepth + 1);
		}
	}
	const colWidth = new Map<number, number>();
	for (const node of nodes) {
		const col = depth.get(node.id) ?? 0;
		const w = sizes.get(node.id)?.w ?? 168;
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

export function edgeGeometry(a: DiagramPos, b: DiagramPos, others?: DiagramPos[]): DiagramEdgeGeom {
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
	const maxLabelW = Math.max(24, len - (trimA + trimB));
	let mx = (ax + bx) / 2;
	let my = (ay + by) / 2 - 4;
	if (others && others.length > 0) {
		const insideOther = (x: number, y: number): boolean =>
			others.some(
				(p) =>
					p !== a &&
					p !== b &&
					p.node.id !== a.node.id &&
					p.node.id !== b.node.id &&
					x >= p.x - 2 &&
					x <= p.x + p.w + 2 &&
					y >= p.y - 2 &&
					y <= p.y + p.h + 2
			);
		if (insideOther(mx, my)) {
			const offsets: Array<[number, number]> = [
				[0, -10],
				[0, 10],
				[-12, 0],
				[12, 0],
				[0, -18],
				[0, 18]
			];
			for (const [ox, oy] of offsets) {
				if (!insideOther(mx + ox, my + oy)) {
					mx += ox;
					my += oy;
					break;
				}
			}
		}
	}
	return {
		x1: ax + ux * trimA,
		y1: ay + uy * trimA,
		x2: bx - ux * trimB,
		y2: by - uy * trimB,
		mx,
		my,
		maxLabelW
	};
}

export function sequenceMessages(visual: DiagramVisual, positions: DiagramPos[]): SequenceLayout {
	const posById = new Map(positions.map((p) => [p.node.id, p]));
	const actorBottom = positions.reduce((max, p) => Math.max(max, p.y + p.h), 8);
	const messages: SequenceMessage[] = [];
	let y = actorBottom + 30;
	let lastMessageY = actorBottom;
	for (const edge of visual.edges) {
		const fromPos = posById.get(edge.from);
		const toPos = posById.get(edge.to);
		if (!fromPos || !toPos) continue;
		const self = edge.from === edge.to;
		let x1 = fromPos.x + fromPos.w / 2;
		let x2 = toPos.x + toPos.w / 2;
		if (!self) {
			const dir = Math.sign(x2 - x1);
			x1 += 4 * dir;
			x2 -= 4 * dir;
		}
		const labelX = self ? x1 + 13 : (x1 + x2) / 2;
		messages.push({ edge, x1, x2, y, labelX, labelY: y - 6, self });
		lastMessageY = y;
		y += 36;
	}
	const lifelineY2 = messages.length > 0 ? lastMessageY + 22 : actorBottom + 22;
	const lifelines = positions.map((p) => ({ x: p.x + p.w / 2, y1: actorBottom + 6, y2: lifelineY2 }));
	const height = messages.length > 0 ? lastMessageY + 30 : actorBottom + 24;
	return { messages, lifelines, height };
}

export function curvedEdgePath(a: DiagramPos, b: DiagramPos, _center: { x: number; y: number }, groupIndex = 0): CurvedEdge {
	if (a === b || a.node.id === b.node.id) {
		const cx = a.x + a.w / 2;
		const top = a.y;
		return {
			d: `M ${cx - 18} ${top} C ${cx - 30} ${top - 30}, ${cx + 30} ${top - 30}, ${cx + 18} ${top}`,
			labelX: cx,
			labelY: top - 34,
			maxLabelW: 72
		};
	}
	const geom = edgeGeometry(a, b);
	const midX = (geom.x1 + geom.x2) / 2;
	const midY = (geom.y1 + geom.y2) / 2;
	const edgeLen = Math.hypot(geom.x2 - geom.x1, geom.y2 - geom.y1) || 1;
	const ux = (geom.x2 - geom.x1) / edgeLen;
	const uy = (geom.y2 - geom.y1) / edgeLen;
	const perpX = -uy;
	const perpY = ux;
	const offsetDist = 18 + groupIndex * 10;
	const controlX = midX + perpX * offsetDist;
	const controlY = midY + perpY * offsetDist;
	return {
		d: `M ${geom.x1} ${geom.y1} Q ${controlX} ${controlY} ${geom.x2} ${geom.y2}`,
		labelX: 0.25 * geom.x1 + 0.5 * controlX + 0.25 * geom.x2,
		labelY: 0.25 * geom.y1 + 0.5 * controlY + 0.25 * geom.y2,
		maxLabelW: Math.max(24, Math.hypot(geom.x2 - geom.x1, geom.y2 - geom.y1))
	};
}

export function memoryRegions(positions: DiagramPos[], visual: DiagramVisual): MemoryRegion[] {
	const regionById = new Map<string, 'stack' | 'heap'>(visual.nodes.map((node) => [node.id, node.region === 'stack' ? 'stack' : 'heap']));
	const regions: MemoryRegion[] = [];
	for (const region of ['stack', 'heap'] as const) {
		const inRegion = positions.filter((p) => (regionById.get(p.node.id) ?? (p.node.region === 'stack' ? 'stack' : 'heap')) === region);
		if (inRegion.length === 0) continue;
		const minX = Math.min(...inRegion.map((p) => p.x));
		const minY = Math.min(...inRegion.map((p) => p.y));
		const maxX = Math.max(...inRegion.map((p) => p.x + p.w));
		const maxY = Math.max(...inRegion.map((p) => p.y + p.h));
		regions.push({
			region,
			label: region === 'stack' ? 'Stack' : 'Heap',
			x: minX - 12,
			y: minY - 26,
			w: maxX - minX + 24,
			h: maxY - minY + 38
		});
	}
	return regions;
}

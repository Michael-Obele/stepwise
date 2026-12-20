import { describe, expect, test } from 'bun:test';
import type { DiagramVisual } from '../src/lib/content/types';
import { computeNodeSizes, edgeGeometry, estWidth, layoutPositions } from '../src/lib/components/player/diagramLayout';
import type { DiagramPos } from '../src/lib/components/player/diagramLayout';

function makeVisual(kind: string): DiagramVisual {
	return {
		kind,
		nodes: [
			{ id: 'a', label: 'Read input' },
			{ id: 'b', label: 'Output' }
		],
		edges: [{ from: 'a', to: 'b', label: 'value stored' }],
		start: ['a'],
		highlights: [['a'], ['b']]
	};
}

describe('diagramLayout edge labels', () => {
	test('flow gap grows to fit a long edge label', () => {
		const visual = makeVisual('flow');
		const positions = layoutPositions(visual, computeNodeSizes(visual.nodes));
		const first = positions[0];
		const second = positions[1];
		expect(second.x - (first.x + first.w)).toBeGreaterThanOrEqual(estWidth('value stored', 13) + 20);
	});

	test('timeline pitch grows to fit a long edge label', () => {
		const visual = makeVisual('timeline');
		const positions = layoutPositions(visual, computeNodeSizes(visual.nodes));
		const first = positions[0];
		const second = positions[1];
		expect(second.x - (first.x + first.w)).toBeGreaterThanOrEqual(estWidth('value stored', 13) + 20);
	});

	test('edgeGeometry moves the label point off a node covering the midpoint', () => {
		const a: DiagramPos = { node: { id: 'a', label: 'Read input' }, x: 0, y: 18, w: 200, h: 64 };
		const b: DiagramPos = { node: { id: 'b', label: 'Output' }, x: 400, y: 18, w: 200, h: 64 };
		const middle: DiagramPos = { node: { id: 'c', label: 'Middle' }, x: 230, y: 35, w: 140, h: 30 };
		const sizes = computeNodeSizes([a.node, b.node, middle.node]);
		const geom = edgeGeometry(a, b, [a, middle, b], sizes, 'value stored');
		const insideMiddle =
			geom.mx >= middle.x - 3 && geom.mx <= middle.x + middle.w + 3 && geom.my >= middle.y - 3 && geom.my <= middle.y + middle.h + 3;
		expect(insideMiddle).toBe(false);
		expect([geom.mx, geom.my]).not.toEqual([300, 46]);
		expect(geom.maxLabelW).toBe(260);
	});
});

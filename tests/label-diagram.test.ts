import { describe, expect, test } from 'bun:test';
import * as v from 'valibot';
import { stepSchema } from '../src/lib/content/schema';
import { lessonTypeEntries } from '../src/lib/content/lessonTypes';

const validStep = {
	type: 'labelDiagram',
	say: 'Place each label on the box it describes.',
	question: 'Which label belongs on each box?',
	caption: 'Data flow',
	why: 'Input arrives first, then it is stored, then printed.',
	distractors: ['Delete variable'],
	visual: {
		kind: 'flow',
		edges: [{ from: 'read', to: 'store', label: 'value stored' }],
		nodes: [
			{ id: 'read', label: 'Read input', sub: 'values arrive' },
			{ id: 'store', label: 'Store in variable' }
		],
		start: ['read'],
		highlights: [['read'], ['store']]
	}
};

describe('labelDiagram step schema', () => {
	test('accepts a valid labelDiagram step', () => {
		expect(v.safeParse(stepSchema, validStep).success).toBe(true);
	});

	test('requires why and a known visual kind', () => {
		const { why: _why, ...noWhy } = validStep;
		expect(v.safeParse(stepSchema, noWhy).success).toBe(false);
		const badKind = { ...validStep, visual: { ...validStep.visual, kind: 'spiral' } };
		expect(v.safeParse(stepSchema, badKind).success).toBe(false);
	});

	test('accepts a valid diagramSpotbug step (edge flaw and node flaw)', () => {
		const base = {
			type: 'diagramSpotbug',
			say: 'One arrow is wrong. Click it.',
			question: 'Which part is wrong?',
			caption: 'Data flow',
			whyChosen: 'The second arrow reads the stored value; it does not store again.',
			whyOthers: ['That part is correct.'],
			visual: {
				kind: 'flow',
				edges: [{ from: 'read', to: 'store', label: 'value stored' }],
				nodes: [
					{ id: 'read', label: 'Read input' },
					{ id: 'store', label: 'Store in variable' }
				],
				start: ['read'],
				highlights: [['read'], ['store']]
			}
		};
		expect(v.safeParse(stepSchema, { ...base, flaw: { from: 'read', to: 'store' } }).success).toBe(true);
		expect(v.safeParse(stepSchema, { ...base, flaw: { nodeId: 'store' }, hint: 'Follow one value.' }).success).toBe(true);
		expect(v.safeParse(stepSchema, { ...base, flaw: {} }).success).toBe(false);
		expect(v.safeParse(stepSchema, { ...base, flaw: { nodeId: 'store', from: 'read' } }).success).toBe(false);
		expect(v.safeParse(stepSchema, { ...base, flaw: { nodeId: 'store', from: 'read', to: 'store' } }).success).toBe(false);
		expect(v.safeParse(stepSchema, { ...base, flaw: { from: 'read' } }).success).toBe(false);
	});

	test('accepts a valid stageOrder step and rejects an empty solutionOrder', () => {
		const base = {
			type: 'stageOrder',
			say: 'Tap the boxes in order.',
			question: 'Tap the boxes in the order the data moves.',
			caption: 'Data flow',
			why: 'Input is read first, stored under a name, then printed.',
			visual: {
				kind: 'boxes',
				edges: [{ from: 'read', to: 'store', label: 'value stored' }],
				nodes: [
					{ id: 'store', label: 'Store in variable' },
					{ id: 'read', label: 'Read input' }
				],
				start: [],
				highlights: [['read'], ['store']]
			}
		};
		expect(v.safeParse(stepSchema, { ...base, solutionOrder: ['read', 'store'] }).success).toBe(true);
		expect(v.safeParse(stepSchema, { ...base, solutionOrder: [] }).success).toBe(false);
	});

	test('every lesson-types showcase entry parses against stepSchema', () => {
		for (const entry of lessonTypeEntries) {
			const r = v.safeParse(stepSchema, entry.step);
			if (!r.success) throw new Error(entry.id + ' showcase step fails stepSchema: ' + JSON.stringify(r.issues?.slice(0, 2)));
		}
	});

	test('showcase has exactly one labelDiagram entry among eighteen', () => {
		expect(lessonTypeEntries).toHaveLength(18);
		expect(lessonTypeEntries.filter((e) => e.id === 'labelDiagram')).toHaveLength(1);
		expect(lessonTypeEntries.filter((e) => e.id === 'diagramSpotbug')).toHaveLength(1);
		expect(lessonTypeEntries.filter((e) => e.id === 'stageOrder')).toHaveLength(1);
	});
});

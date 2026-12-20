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

	test('every lesson-types showcase entry parses against stepSchema', () => {
		for (const entry of lessonTypeEntries) {
			const r = v.safeParse(stepSchema, entry.step);
			if (!r.success) throw new Error(entry.id + ' showcase step fails stepSchema: ' + JSON.stringify(r.issues?.slice(0, 2)));
		}
	});

	test('showcase has exactly one labelDiagram entry among sixteen', () => {
		expect(lessonTypeEntries).toHaveLength(16);
		expect(lessonTypeEntries.filter((e) => e.id === 'labelDiagram')).toHaveLength(1);
	});
});

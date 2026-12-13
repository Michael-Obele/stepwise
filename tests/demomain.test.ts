import { describe, expect, test } from 'bun:test';
import { lessonSchema, v } from '../src/lib/content/schema';
import { runProfile } from '../src/lib/runner/profiles';

function lessonWithEdit(demo: unknown): Record<string, unknown> {
	return {
		schema: 1,
		id: '01-demo',
		title: 'Demo lesson',
		concept: 'hello',
		prerequisites: [],
		minutes: 5,
		sources: ['https://docs.python.org/3/tutorial/introduction.html'],
		steps: [
			{ type: 'say', say: 'Say something plain.' },
			{
				type: 'showCode',
				lang: 'python',
				code: 'print(1)',
				expectedOutput: '1',
				focus: [{ lines: [1, 1], note: 'Print one.' }],
				say: 'Read the line.',
			},
			{
				type: 'predict',
				lang: 'python',
				code: 'print(1)',
				question: 'What prints?',
				choices: ['1', '2'],
				answerIndex: 0,
				whyChosen: 'It prints 1.',
				whyOthers: ['2 is not printed.'],
				say: 'Predict it.',
			},
			{
				type: 'edit',
				lang: 'python',
				say: 'Write the body yourself.',
				starter: 'def add(a, b):\n    return 0',
				task: 'Make add return the sum.',
				solution: 'def add(a, b):\n    return a + b',
				tests: [{ name: 'add', files: { 'test_main.py': 'import unittest\n' } }],
				...(demo !== undefined ? { demo } : {}),
			},
			{ type: 'recap', say: 'Wrap up.', bullets: ['One fact.', 'Two facts.', 'Three facts.'], nextConcept: null },
		],
	};
}

describe('edit step demo schema', () => {
	test('accepts an edit step with a demo main and inputs', () => {
		const demo = {
			main: 'import sys\n\nif __name__ == "__main__":\n    a, b = sys.stdin.read().splitlines()\n    print(add(int(a), int(b)))',
			inputs: [
				{ id: 'a', label: 'First number', default: '2' },
				{ id: 'b', label: 'Second number', default: '3' },
			],
		};
		const r = v.safeParse(lessonSchema, lessonWithEdit(demo));
		expect(r.success).toBe(true);
		if (r.success) {
			const step = r.output.steps[3];
			expect(step.type).toBe('edit');
			if (step.type === 'edit') {
				expect(step.demo?.main).toBe(demo.main);
				expect(step.demo?.inputs?.length).toBe(2);
			}
		}
	});

	test('still accepts the same edit step without a demo', () => {
		expect(v.safeParse(lessonSchema, lessonWithEdit(undefined)).success).toBe(true);
	});

	test('rejects an empty demo.main', () => {
		const r = v.safeParse(lessonSchema, lessonWithEdit({ main: '' }));
		expect(r.success).toBe(false);
	});

	test('rejects more than six demo inputs', () => {
		const inputs = Array.from({ length: 7 }, (_, i) => ({ id: 'v' + i, label: 'Value ' + i }));
		const r = v.safeParse(lessonSchema, lessonWithEdit({ main: 'print(1)', inputs }));
		expect(r.success).toBe(false);
	});
});

describe('runProfile demoMain guards', () => {
	test('demoMain combined with testFiles is skipped before any run', async () => {
		const r = await runProfile('python-run', {
			code: 'def add(a, b):\n    return a + b',
			demoMain: 'print(add(1, 2))',
			testFiles: { 'test_main.py': 'import unittest\n' },
		});
		expect(r.kind).toBe('skipped');
		if (r.kind === 'skipped') expect(r.reason).toContain('demoMain cannot combine with testFiles');
	});

	test('empty demoMain with testFiles runs the python tests (remote-form regression)', async () => {
		for (const demoMain of ['', '  \n\t']) {
			const r = await runProfile('python-test', {
				code: 'def add(a, b):\n    return a + b',
				testFiles: {
					'test_main.py':
						'import unittest\n\nfrom main import add\n\n\nclass TestAdd(unittest.TestCase):\n    def test_add_positive(self):\n        self.assertEqual(add(2, 3), 5)\n\n    def test_add_negative(self):\n        self.assertEqual(add(-1, 1), 0)\n\n\nif __name__ == "__main__":\n    unittest.main()\n',
				},
				demoMain,
			});
			expect(r.kind).toBe('tests-passed');
		}
	});

	test('demoMain over 16000 characters is skipped', async () => {
		const r = await runProfile('python-run', { code: 'x = 1', demoMain: 'x'.repeat(16001) });
		expect(r.kind).toBe('skipped');
		if (r.kind === 'skipped') expect(r.reason).toContain('16000');
	});
});

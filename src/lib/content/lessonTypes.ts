import type { Step } from './types';

export type LessonTypeEntry = {
	id: Step['type'];
	label: string;
	group: string;
	blurb: string;
	askHint: string;
	step: Step;
	trackId: string;
};

// Ordered showcase entries, one minimal valid step per type. The id is the
// exact step type name used in lesson JSON and in prompts to an AI.
export const lessonTypeEntries: LessonTypeEntry[] = [
	{
		id: 'say',
		trackId: 'python',
		label: 'Say',
		group: 'Read',
		blurb: 'Plain teaching text with no task. It introduces an idea before the learner does anything with it.',
		askHint: 'Start with a short say step that introduces the idea in plain words.',
		step: {
			type: 'say',
			say: 'A variable holds a value under a name. You will store a number, read it back, and change it.'
		}
	},
	{
		id: 'showCode',
		trackId: 'python',
		label: 'Show code',
		group: 'Read',
		blurb: 'A short program to read, with key lines highlighted. It is the worked example other steps build on.',
		askHint: 'Show the worked example with showCode before asking me to predict.',
		step: {
			type: 'showCode',
			say: 'Read the two lines. The first stores a value, and the second prints it.',
			lang: 'python',
			code: 'count = 3\nprint(count)',
			expectedOutput: '3',
			focus: [{ lines: [1, 2], note: 'count stores 3, then print reads it.', goal: 'Store and print count' }]
		}
	},
	{
		id: 'diagram',
		trackId: 'python',
		label: 'Diagram',
		group: 'Read',
		blurb: 'Boxes and arrows for structure or flow that words carry badly. The learner steps through the highlights.',
		askHint: 'Add a diagram for the flow before showing the code.',
		step: {
			type: 'diagram',
			say: 'Follow the data. It arrives, gets a name, then prints.',
			caption: 'Data moves from input to a variable to the screen',
			stageNotes: ['Input values arrive first.', 'The variable stores the value under a name.', 'Print shows the stored value.'],
			visual: {
				kind: 'flow',
				nodes: [
					{ id: 'read', label: 'Read input', sub: 'values arrive' },
					{ id: 'store', label: 'Store in variable', sub: 'name holds value' },
					{ id: 'print', label: 'Print result', sub: 'value shown' }
				],
				edges: [
					{ from: 'read', to: 'store', label: 'value stored' },
					{ from: 'store', to: 'print', label: 'value read' }
				],
				start: ['read'],
				highlights: [['read'], ['store'], ['print']]
			}
		}
	},
	{
		id: 'predict',
		trackId: 'python',
		label: 'Predict',
		group: 'Answer',
		blurb: 'Show code and ask what it prints. The learner commits to an answer before running anything.',
		askHint: 'Ask me to predict the output before I run the code.',
		step: {
			type: 'predict',
			say: 'Predict the result before running. count starts at 2, then grows by 3.',
			lang: 'python',
			code: 'count = 2\ncount += 3\nprint(count)',
			question: 'What does this program print?',
			choices: ['5', '2', '23'],
			answerIndex: 0,
			whyChosen: 'count starts at 2, then += 3 makes it 5.',
			whyOthers: ['2 is the value before += 3 runs.', '23 joins the digits; += adds numbers, it does not join text.']
		}
	},
	{
		id: 'quiz',
		trackId: 'python',
		label: 'Quiz',
		group: 'Answer',
		blurb: 'A question with no code attached. It checks one taught fact or rule.',
		askHint: 'Add a short quiz on the rule you just taught.',
		step: {
			type: 'quiz',
			say: 'One quick check on zero values.',
			question: 'In Go, what is the zero value of a bool?',
			choices: ['false', 'true', '0'],
			answerIndex: 0,
			whyChosen: 'A bool zero value is false.',
			whyOthers: ['true is the other bool value, but it is not the zero value.', '0 is the int zero value; a bool zero is false.']
		}
	},
	{
		id: 'fill',
		trackId: 'python',
		label: 'Fill',
		group: 'Write',
		blurb: 'Code with blanks to pick from choices. It is a small writing task with the shape already given.',
		askHint: 'Let me fill in the missing pieces before writing code from scratch.',
		step: {
			type: 'fill',
			say: 'Assign the number 4 to count yourself, so the print line shows 4.',
			code: 'count = {{blank1}}\nprint(count)',
			expectedOutput: '4',
			blanks: [
				{
					id: 'blank1',
					choices: ['4', 'four', 'count'],
					answerIndex: 0,
					why: '4 assigns the number four. four is a name that does not exist yet, and count on the right side would read count before its first assignment.'
				}
			]
		}
	},
	{
		id: 'edit',
		trackId: 'go',
		label: 'Edit',
		group: 'Write',
		blurb: 'A starter program to fix in the editor, checked by tests. The learner writes the missing or wrong part.',
		askHint: 'Give me an edit step to fix after the worked example.',
		step: {
			type: 'edit',
			say: 'Fix head to return the first element. The starter returns the last element instead.',
			lang: 'go',
			starter: 'package main\n\nfunc head(s []int) int {\n\treturn s[len(s)-1]\n}\n\nfunc main() {}\n',
			task: 'Make head return the first element of the slice.',
			solution: 'package main\n\nfunc head(s []int) int {\n\treturn s[0]\n}\n\nfunc main() {}\n',
			tests: [
				{
					name: 'visible',
					files: {
						'main_test.go':
							'package main\n\nimport "testing"\n\nfunc TestHead(t *testing.T) {\n\tif got := head([]int{5, 6, 7}); got != 5 {\n\t\tt.Errorf("head = %d, want 5", got)\n\t}\n}\n'
					}
				}
			]
		}
	},
	{
		id: 'run',
		trackId: 'python',
		label: 'Run',
		group: 'Write',
		blurb: 'Code to run as it is. It executes on your machine and shows the output next to the expected output.',
		askHint: 'Add a run step so I can execute the finished program myself.',
		step: {
			type: 'run',
			say: 'Run this yourself. The expression adds two numbers and prints the total.',
			lang: 'python',
			code: 'print(2 + 3)',
			expectedOutput: '5',
			note: 'Press Run. The expression adds to 5.'
		}
	},
	{
		id: 'parsons',
		trackId: 'python',
		label: 'Parsons',
		group: 'Arrange and match',
		blurb: 'Lines of code in a tray to drag or move into order, with one line that does not belong. It bridges showing code and writing it.',
		askHint: 'Use parsons more often.',
		step: {
			type: 'parsons',
			say: 'Assemble the loop yourself. One tray line does not belong.',
			lang: 'python',
			task: 'Assemble a program that prints Ada, then Grace.',
			lines: [
				{ id: 'print-name', code: '    print(name)' },
				{ id: 'loop-open', code: 'for name in names:' },
				{ id: 'extra-print', code: "print('extra')" },
				{ id: 'names-decl', code: "names = ['Ada', 'Grace']" }
			],
			solutionOrder: ['names-decl', 'loop-open', 'print-name'],
			expectedOutput: 'Ada\nGrace',
			distractors: [{ id: 'extra-print', why: 'Placing it adds an extra line to the output, so the output no longer matches the expected output.' }],
			explanation: 'The list is declared first, then the loop visits each name in order and prints it. The extra print stays in the tray.'
		}
	},
	{
		id: 'order',
		trackId: 'python',
		label: 'Order',
		group: 'Arrange and match',
		blurb: 'Items to put in sequence. It fits process steps and the order events happen in.',
		askHint: 'Add an order step for the steps of the process.',
		step: {
			type: 'order',
			say: 'Put the steps in the order you would do them.',
			question: 'Put these steps in order.',
			items: [
				{ id: 'run-code', text: 'Run the file' },
				{ id: 'read-output', text: 'Read the output' },
				{ id: 'write-code', text: 'Write the code' }
			],
			solutionOrder: ['write-code', 'run-code', 'read-output'],
			explanation: 'You write the code first, run the file next, and read its output last.'
		}
	},
	{
		id: 'match',
		trackId: 'python',
		label: 'Match',
		group: 'Arrange and match',
		blurb: 'Pair each item on the left with its match on the right. It fits terms, symbols, and what they mean.',
		askHint: 'Add a match step for the new terms and what they mean.',
		step: {
			type: 'match',
			say: 'Match each word to what it means.',
			question: 'Match each word to its meaning.',
			pairs: [
				{ id: 'variable', left: 'variable', right: 'a name that holds a value', why: 'A variable stores a value under a name.' },
				{ id: 'loop', left: 'loop', right: 'repeats blocks of code', why: 'A loop runs its block again and again.' },
				{ id: 'function', left: 'function', right: 'a named block you can call', why: 'A function groups code under a name you call later.' }
			],
			options: ['repeats blocks of code', 'a value that never changes', 'a name that holds a value', 'a named block you can call'],
			distractors: ['a value that never changes'],
			explanation: 'Each word names the idea on its right. The extra option matches no word on the left.'
		}
	},
	{
		id: 'labelDiagram',
		trackId: 'python',
		label: 'Label diagram',
		group: 'Arrange and match',
		blurb: 'A diagram with its labels removed. The learner places each label on the right box, then checks. Placing beats watching: they must commit to what each part does.',
		askHint: 'Use a label-the-diagram step for the data flow.',
		step: {
			type: 'labelDiagram',
			say: 'Follow the data. Place each label on the box it describes.',
			question: 'Which label belongs on each box?',
			caption: 'Data moves from input to a variable to the screen',
			why: 'Input arrives first, is stored under a name, then printed from that name.',
			distractors: ['Delete variable'],
			visual: {
				kind: 'flow',
				nodes: [
					{ id: 'read', label: 'Read input', sub: 'values arrive' },
					{ id: 'store', label: 'Store in variable', sub: 'name holds value' },
					{ id: 'print', label: 'Print result', sub: 'value shown' }
				],
				edges: [
					{ from: 'read', to: 'store', label: 'value stored' },
					{ from: 'store', to: 'print', label: 'value read' }
				],
				start: ['read'],
				highlights: [['read'], ['store'], ['print']]
			}
		}
	},
	{
		id: 'stageOrder',
		trackId: 'python',
		label: 'Stage order',
		group: 'Arrange and match',
		blurb: 'The learner taps diagram boxes in the order data moves through them; badges show the sequence being built.',
		askHint: 'Use a stage-order diagram so I sequence the flow myself.',
		step: {
			type: 'stageOrder',
			say: 'The boxes are shown out of order. Tap them in the order the data moves.',
			question: 'Tap the boxes in the order the data moves.',
			caption: 'Data flow',
			visual: {
				kind: 'boxes',
				nodes: [
					{ id: 'store', label: 'Store in variable', sub: 'name holds value' },
					{ id: 'print', label: 'Print result', sub: 'value shown' },
					{ id: 'read', label: 'Read input', sub: 'values arrive' }
				],
				edges: [
					{ from: 'read', to: 'store', label: 'value stored' },
					{ from: 'store', to: 'print', label: 'value read' }
				],
				start: [],
				highlights: [['read'], ['store'], ['print']]
			},
			solutionOrder: ['read', 'store', 'print'],
			why: 'Input is read first, stored under a name, then printed from that name.'
		}
	},
	{
		id: 'trace',
		trackId: 'python',
		label: 'Trace',
		group: 'Trace and debug',
		blurb: 'Step through a program in frames, from one key line to the next, and watch a variable value change. It fits stateful code before writing it yourself.',
		askHint: 'Add a trace step so I can follow the value change line by line.',
		step: {
			type: 'trace',
			say: 'Trace n frame by frame. It starts at 0, then two lines change it.',
			lang: 'python',
			code: 'n = 0\nn = 4\nn += 1\nprint(n)',
			expectedOutput: '5',
			frames: [
				{ afterLine: 1, vars: [{ name: 'n', value: '0', expr: 'n = 0' }], note: 'The first line sets n to 0.' },
				{ afterLine: 3, vars: [{ name: 'n', value: '5' }], note: 'Line 2 sets 4, then line 3 adds 1.' }
			],
			questionFrame: 1,
			questionVar: 'n',
			question: 'After line 3, what is n?',
			choices: ['5', '4', '0'],
			answerIndex: 0,
			whyChosen: 'Line 2 sets n to 4, and line 3 adds 1, giving 5.',
			whyOthers: ['4 is the value after line 2, before line 3 adds 1.', '0 is the value after line 1, before the assignments.']
		}
	},
	{
		id: 'spotbug',
		trackId: 'python',
		label: 'Spot the bug',
		group: 'Trace and debug',
		blurb: 'Find the one wrong line in a program, then see the fix. It works best after the learner understands the code.',
		askHint: 'Add a spotbug step after I understand the code, and explain why the line is wrong.',
		step: {
			type: 'spotbug',
			say: 'One line is wrong. This program should print the length, then the first element.',
			lang: 'python',
			question: 'Which line is the bug?',
			code: 'scores = [10, 20, 30]\nprint(len(scores))\nprint(scores[1])',
			bugLine: 3,
			fixedCode: 'scores = [10, 20, 30]\nprint(len(scores))\nprint(scores[0])',
			expectedOutput: '3\n10',
			hint: 'The first element sits at index 0.',
			explanation: 'Indexes start at 0, so scores[0] reads the first element, 10. scores[1] reads the second element, 20.'
		}
	},
	{
		id: 'diagramSpotbug',
		trackId: 'python',
		label: 'Diagram spot-the-flaw',
		group: 'Trace and debug',
		blurb: 'A labelled diagram with exactly one wrong part. The learner clicks the flawed box or arrow, then checks.',
		askHint: 'Add a spot-the-flaw diagram step.',
		step: {
			type: 'diagramSpotbug',
			say: 'One arrow in this diagram is wrong. Click it, then check.',
			question: 'Which part of the diagram is wrong?',
			caption: 'Data flow',
			visual: {
				kind: 'flow',
				nodes: [
					{ id: 'read', label: 'Read input' },
					{ id: 'store', label: 'Store in variable' },
					{ id: 'print', label: 'Print result' }
				],
				edges: [
					{ from: 'read', to: 'store', label: 'value stored' },
					{ from: 'store', to: 'print', label: 'value stored' }
				],
				start: ['read'],
				highlights: [['read'], ['store'], ['print']]
			},
			flaw: { from: 'store', to: 'print' },
			hint: 'Follow one value from input to screen.',
			whyChosen: 'The second arrow carries the value OUT of the variable, so it reads the stored value; it does not store again.',
			whyOthers: ['That part is correct. Follow the data: input is stored once, then read by print.']
		}
	},
	{
		id: 'recall',
		trackId: 'python',
		label: 'Recall',
		group: 'Remember',
		blurb: 'Fill the missing words in a summary from memory, at the end of a lesson. This demo uses choice mode; text mode asks the learner to type the words.',
		askHint: 'End with a recall step on the core rule before the recap.',
		step: {
			type: 'recall',
			say: 'Close without looking back. Recall the final and const rule.',
			mode: 'choice',
			template: 'A {{blank1}} value is set at run time, while a {{blank2}} value is known at compile time.',
			blanks: [
				{ id: 'blank1', choices: ['final', 'const'], answerIndex: 0, why: 'final gets its value when the program runs. const is known at compile time, so it cannot fill this blank.' },
				{ id: 'blank2', choices: ['const', 'final'], answerIndex: 0, why: 'const is known at compile time. final gets its value at run time, so it cannot fill this blank.' }
			],
			nextConcept: null
		}
	},
	{
		id: 'recap',
		trackId: 'python',
		label: 'Recap',
		group: 'Remember',
		blurb: 'A short closing list of what the lesson taught. It restates only facts the lesson already showed.',
		askHint: 'Close with a recap that lists only what the lesson showed.',
		step: {
			type: 'recap',
			say: 'Close by naming what you used.',
			bullets: [
				'A variable stores a value under a name.',
				'print shows the stored value on the screen.',
				'The += line adds to the stored value.'
			],
			nextConcept: null
		}
	}
];

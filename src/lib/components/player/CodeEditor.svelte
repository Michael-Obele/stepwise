<script lang="ts">
	import { onMount } from 'svelte';
	import { Compartment, EditorState, type Extension, Transaction } from '@codemirror/state';
	import {
		EditorView,
		keymap,
		lineNumbers,
		highlightSpecialChars,
		drawSelection,
		dropCursor,
		highlightActiveLine,
		type Command
	} from '@codemirror/view';
	import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
	import { HighlightStyle, StreamLanguage, bracketMatching, syntaxHighlighting } from '@codemirror/language';
	import {
		autocompletion,
		closeBrackets,
		closeBracketsKeymap,
		completionKeymap,
		type CompletionSource
	} from '@codemirror/autocomplete';
	import { buildCompletions } from './codeCompletions';
	import { tags } from '@lezer/highlight';
	import { rust } from '@codemirror/lang-rust';
	import { go } from '@codemirror/lang-go';
	import { python } from '@codemirror/lang-python';
	import { dart } from '@codemirror/legacy-modes/mode/clike';

	// Our own CodeMirror 6 integration. The view is created in onMount so SSR
	// only renders the themed host div; every consumer speaks through props.
	let {
		value = $bindable(''),
		lang,
		ariaLabel,
		disabled = false,
		class: wrapperClass = '',
		minRows = 6,
		resizable = false,
		onchange,
		onkeydown,
		viewEl = $bindable(undefined)
	}: {
		value?: string;
		lang: string;
		ariaLabel: string;
		disabled?: boolean;
		class?: string;
		minRows?: number;
		resizable?: boolean;
		onchange?: (text: string) => void;
		onkeydown?: (event: KeyboardEvent, view: EditorView) => boolean | void;
		viewEl?: EditorView | undefined;
	} = $props();

	let host = $state<HTMLDivElement>();
	let view: EditorView | undefined;
	// True while an external value change is dispatched, so the update listener
	// does not echo it back as user input.
	let syncing = false;
	// Last text this component itself produced or accepted, used to tell an
	// external value change from the parent catching up with our own edit.
	let lastValue = value;

	const readOnly = new Compartment();
	const attrs = new Compartment();
	const completions = new Compartment();

	function languageFor(raw: string): Extension {
		const key = raw.trim().toLowerCase().replace(/-(run|test)$/, '');
		if (key === 'rust') return rust();
		if (key === 'go') return go();
		if (key === 'python') return python();
		if (key === 'dart') return StreamLanguage.define(dart);
		return [];
	}

	function completionExtensions(raw: string): Extension {
		const source: CompletionSource = (context) => {
			const word = context.matchBefore(/[\w$]+/);
			if (!word && !context.explicit) return null;
			return {
				from: word ? word.from : context.pos,
				options: buildCompletions(raw, context.state.doc.toString()),
				validFor: /^[\w$]*$/
			};
		};
		return autocompletion({ override: [source], activateOnTyping: true });
	}

	function readOnlyExtensions(isDisabled: boolean): Extension {
		return isDisabled ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : [];
	}

	function attrsFor(label: string): Extension {
		return EditorView.contentAttributes.of({
			'aria-label': label,
			'aria-multiline': 'true',
			spellcheck: 'false',
			autocapitalize: 'off',
			autocorrect: 'off'
		});
	}

	const highlightStyle = HighlightStyle.define([
		{
			tag: [tags.keyword, tags.controlKeyword, tags.moduleKeyword, tags.operatorKeyword, tags.definitionKeyword],
			color: 'var(--cm-keyword)'
		},
		{
			tag: [tags.string, tags.special(tags.string), tags.regexp, tags.character],
			color: 'var(--cm-string)'
		},
		{
			tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
			color: 'var(--cm-comment)',
			fontStyle: 'italic'
		},
		{ tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--cm-number)' },
		{
			tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.macroName],
			color: 'var(--cm-function)'
		},
		{
			tag: [tags.typeName, tags.className, tags.namespace, tags.standard(tags.name)],
			color: 'var(--cm-type)'
		},
		{ tag: [tags.propertyName, tags.attributeName], color: 'var(--cm-type)' },
		{ tag: [tags.operator, tags.punctuation], color: 'var(--cm-operator)' },
		{ tag: tags.tagName, color: 'var(--cm-keyword)' },
		{ tag: tags.heading, color: 'var(--cm-keyword)', fontWeight: 'bold' },
		{ tag: tags.strong, fontWeight: 'bold' },
		{ tag: tags.emphasis, fontStyle: 'italic' },
		{ tag: tags.link, color: 'var(--cm-function)', textDecoration: 'underline' },
		{ tag: tags.invalid, color: 'var(--cm-invalid)', textDecoration: 'underline wavy' }
	]);

	// Same key behaviour the textarea had: Tab inserts four spaces over the
	// selection, Enter continues the line indent (+4 after { or :), Escape blurs.
	const insertTab: Command = (v) => {
		if (v.state.facet(EditorState.readOnly)) return true;
		v.dispatch(v.state.replaceSelection('    '));
		return true;
	};

	const leaveEditor: Command = (v) => {
		v.contentDOM.blur();
		return true;
	};

	const continueIndent: Command = (v) => {
		if (v.state.facet(EditorState.readOnly)) return true;
		const sel = v.state.selection.main;
		const before = v.state.sliceDoc(0, sel.from);
		const line = before.slice(before.lastIndexOf('\n') + 1);
		const indent = /^[ \t]*/.exec(line)?.[0] ?? '';
		const extra = /[{:]$/.test(line.trimEnd()) ? '    ' : '';
		v.dispatch(v.state.replaceSelection('\n' + indent + extra));
		return true;
	};

	function editorTheme(isResizable: boolean): Extension {
		return EditorView.theme({
			'&': { backgroundColor: 'transparent', color: 'var(--cm-text)', fontSize: '0.875rem' },
			'&.cm-focused': { outline: 'none' },
			'.cm-scroller': {
				fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
				lineHeight: '1.5rem',
				overflow: 'auto',
				minHeight: 'calc(var(--cm-min-rows, 6) * 1.5rem + 1.5rem)',
				...(isResizable ? { resize: 'vertical' } : { maxHeight: '30rem' })
			},
			'.cm-content': { padding: '0.75rem 0', caretColor: 'var(--cm-caret)' },
			'.cm-line': { padding: '0 0.75rem' },
			'.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--cm-caret)' },
			'.cm-gutters': {
				backgroundColor: 'var(--cm-gutter-bg)',
				color: 'var(--cm-gutter-text)',
				border: 'none',
				paddingTop: '0.75rem'
			},
			'.cm-lineNumbers .cm-gutterElement': { padding: '0 0.75rem 0 1rem', minWidth: '2.5rem' },
			'.cm-activeLine': { backgroundColor: 'var(--cm-active-line)' },
			'.cm-activeLineGutter': { backgroundColor: 'var(--cm-active-line)' },
			'&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
				backgroundColor: 'var(--cm-selection)'
			},
			'.cm-matchingBracket': {
				backgroundColor: 'var(--cm-match-bg)',
				outline: '1px solid var(--cm-match-outline)'
			},
			// Selected row ties CM baseTheme at (0,4,2) and wins by source order; keep after it if another theme is added.
			'.cm-tooltip.cm-tooltip-autocomplete': {
				backgroundColor: 'var(--cm-tooltip-bg)',
				border: '1px solid var(--cm-tooltip-border)',
				color: 'var(--cm-tooltip-text)',
				'& > ul > li[aria-selected]': {
					backgroundColor: 'var(--cm-tooltip-selected-bg)',
					color: 'var(--cm-tooltip-selected-text)'
				}
			}
		});
	}

	function buildExtensions(): Extension[] {
		return [
			lineNumbers(),
			highlightSpecialChars(),
			history(),
			drawSelection(),
			dropCursor(),
			highlightActiveLine(),
			bracketMatching(),
			closeBrackets(),
			syntaxHighlighting(highlightStyle),
			EditorView.lineWrapping,
			EditorView.domEventHandlers({
				keydown(event, v) {
					return onkeydown?.(event, v) === true;
				}
			}),
			keymap.of([
				...completionKeymap,
				{ key: 'Tab', run: insertTab },
				{ key: 'Escape', run: leaveEditor },
				{ key: 'Enter', run: continueIndent },
				{ key: 'Shift-Enter', run: continueIndent },
				// Ctrl/Cmd+Enter goes to onkeydown above; with no handler it is a no-op
				// like the textarea, instead of the default blank-line insert.
				{ key: 'Mod-Enter', run: () => true },
				...closeBracketsKeymap,
				...defaultKeymap,
				...historyKeymap
			]),
			readOnly.of(readOnlyExtensions(disabled)),
			attrs.of(attrsFor(ariaLabel)),
			languageFor(lang),
			completions.of(completionExtensions(lang)),
			EditorView.updateListener.of((update) => {
				if (!update.docChanged || syncing) return;
				const text = update.state.doc.toString();
				lastValue = text;
				value = text;
				onchange?.(text);
			}),
			editorTheme(resizable)
		];
	}

	onMount(() => {
		if (!host) return;
		const instance = new EditorView({
			state: EditorState.create({ doc: value, extensions: buildExtensions() }),
			parent: host
		});
		view = instance;
		viewEl = instance;
		return () => {
			instance.destroy();
			view = undefined;
			viewEl = undefined;
		};
	});

	// External value changes (file switch, starter reset, stored try-it text)
	// replace the document; edits made in the view are ignored here.
	$effect(() => {
		const next = value;
		if (!view || next === lastValue) return;
		lastValue = next;
		const current = view.state.doc.toString();
		if (next === current) return;
		syncing = true;
		try {
			// Navigation is not an edit: keeping it out of history stops undo
			// from reverting a file switch and routing the old file's text
			// into the active one.
			view.dispatch({
				changes: { from: 0, to: current.length, insert: next },
				annotations: Transaction.addToHistory.of(false)
			});
		} finally {
			syncing = false;
		}
	});

	$effect(() => {
		const isDisabled = disabled;
		view?.dispatch({ effects: readOnly.reconfigure(readOnlyExtensions(isDisabled)) });
	});

	$effect(() => {
		const label = ariaLabel;
		view?.dispatch({ effects: attrs.reconfigure(attrsFor(label)) });
	});

	$effect(() => {
		const key = lang;
		view?.dispatch({ effects: completions.reconfigure(completionExtensions(key)) });
	});
</script>

<div
	bind:this={host}
	class="cm-shell relative min-w-0 focus-within:ring-2 focus-within:ring-emerald-700 focus-within:ring-inset {wrapperClass}"
	class:cm-disabled={disabled}
	style="--cm-min-rows: {minRows}; min-height: calc(var(--cm-min-rows, 6) * 1.5rem + 1.5rem)"
></div>

<style>
	/* Light values are AA on white (the editor surface) and on paper; dark
	   values are AA on pine-800 (editor surface) and stronger on pine-950. */
	.cm-shell.cm-disabled {
		opacity: 0.4;
	}
	.cm-shell {
		--cm-text: #171717;
		--cm-caret: #171717;
		--cm-keyword: #be123c;
		--cm-string: #047857;
		--cm-comment: #5f6b7a;
		--cm-number: #9a4a08;
		--cm-function: #0369a1;
		--cm-type: #0c4a6e;
		--cm-operator: #404040;
		--cm-invalid: #be123c;
		--cm-gutter-bg: #f5f5f5;
		--cm-gutter-text: #666666;
		--cm-active-line: rgb(0 0 0 / 0.03);
		--cm-selection: rgb(5 150 105 / 0.25);
		--cm-match-bg: rgb(4 120 87 / 0.15);
		--cm-match-outline: #047857;
		--cm-tooltip-bg: #ffffff;
		--cm-tooltip-border: #666666;
		--cm-tooltip-text: #171717;
		--cm-tooltip-selected-bg: #047857;
		--cm-tooltip-selected-text: #ffffff;
	}
	:global(.dark) .cm-shell {
		--cm-text: #f5f5f5;
		--cm-caret: #f5f5f5;
		--cm-keyword: #fda4af;
		--cm-string: #6ee7b7;
		--cm-comment: #9aa7b4;
		--cm-number: #fcd34d;
		--cm-function: #7dd3fc;
		--cm-type: #bae6fd;
		--cm-operator: #d4d4d4;
		--cm-invalid: #fda4af;
		--cm-gutter-bg: #0c231c;
		--cm-gutter-text: #a3a3a3;
		--cm-active-line: rgb(255 255 255 / 0.05);
		--cm-selection: rgb(110 231 183 / 0.25);
		--cm-match-bg: rgb(110 231 183 / 0.2);
		--cm-match-outline: #6ee7b7;
		--cm-tooltip-bg: #1d3a2f;
		--cm-tooltip-border: #a3a3a3;
		--cm-tooltip-text: #f5f5f5;
		--cm-tooltip-selected-bg: #6ee7b7;
		--cm-tooltip-selected-text: #071613;
	}
</style>
<script lang="ts">
	import { untrack } from 'svelte';
	import { highlightCode } from '../../remote/index';
	import type { HighlightedCode } from '../../content/types';

	// Overlay editor: the real <textarea> stays on top (transparent text,
	// visible caret) so native undo, IME composition, selection and the
	// parent's input handlers behave exactly as a plain textarea. A
	// <pre aria-hidden> behind it renders the same text with Shiki token
	// colors fetched (debounced) from the highlightCode remote command.
	//
	// Layout choice: the textarea is IN FLOW (relative, block) rather than
	// absolute, so its rows attribute (and a user's resize-y drag) sets the
	// wrapper's height; the <pre> is absolute inset-0 behind it. Scrolling
	// inside the textarea (overflow shrinks it, or horizontal overflow) is
	// mirrored onto the pre (overflow-hidden elements still accept
	// programmatic scrollTop/scrollLeft), keeping tokens under the caret.
	let {
		value = $bindable(''),
		lang,
		ariaLabel,
		class: wrapperClass = '',
		rows,
		minRows,
		disabled = false,
		resizable = false,
		textareaEl = $bindable(undefined),
		oninput,
		onkeydown
	}: {
		value?: string;
		lang: string;
		ariaLabel: string;
		class?: string;
		rows?: number;
		minRows?: number;
		disabled?: boolean;
		resizable?: boolean;
		textareaEl?: HTMLTextAreaElement | undefined;
		oninput?: (event: Event) => void;
		onkeydown?: (event: KeyboardEvent) => void;
	} = $props();

	// ONE shared metrics string for pre + textarea: identical font, padding,
	// leading, tab size and whitespace handling is what keeps token glyphs
	// registered under the transparent textarea text.
	const metrics = 'p-3 font-mono text-sm leading-6 whitespace-pre [tab-size:4]';
	const effectiveRows = $derived(Math.max(rows ?? 0, minRows ?? 0) || undefined);

	let preEl = $state<HTMLPreElement | undefined>(undefined);
	let highlighted = $state<HighlightedCode | null>(null);
	let highlightedFor = $state<string | null>(null);
	// Tokens are only shown when they were tokenized from the CURRENT value:
	// while a re-highlight is pending the plain-text path renders instead,
	// so stale token text can never show through the transparent textarea.
	const showHighlighted = $derived(
		highlighted !== null &&
			highlightedFor === value &&
			highlighted.lines.length === value.split('\n').length
	);

	const SUPPORTED = ['go', 'dart', 'rust', 'python'];
	function normalizeLang(raw: string): string | null {
		const key = raw.trim().toLowerCase().replace(/-(run|test)$/, '');
		return SUPPORTED.includes(key) ? key : null;
	}
	const MAX_CODE = 16000;
	let seq = 0;
	let timer: ReturnType<typeof setTimeout> | undefined = undefined;
	let lastRequestedKey = '';

	$effect(() => {
		const code = value;
		const rawLang = lang;
		const mySeq = ++seq;
		clearTimeout(timer);
		const failPlain = () => {
			highlighted = null;
			highlightedFor = null;
		};
		if (!code || code.length > MAX_CODE) {
			untrack(failPlain);
			lastRequestedKey = '';
			return () => {
				clearTimeout(timer);
				seq++;
			};
		}
		const normalized = normalizeLang(rawLang);
		if (!normalized) {
			untrack(failPlain);
			lastRequestedKey = '';
			return () => {
				clearTimeout(timer);
				seq++;
			};
		}
		const requestKey = normalized + '\u0000' + code;
		if (requestKey === lastRequestedKey && untrack(() => highlightedFor) === code) return;
		timer = setTimeout(async () => {
			if (mySeq !== seq) return;
			try {
				const result = await highlightCode({ lang: normalized as 'go' | 'dart' | 'rust' | 'python', code });
				if (mySeq !== seq) return;
				lastRequestedKey = requestKey;
				if (result?.lines && result.lines.length === code.split('\n').length) {
					highlighted = { lines: result.lines };
					highlightedFor = code;
				} else {
					failPlain();
				}
			} catch {
				// Deployed static copy without remote functions (or a dropped
				// request): plain text is the fully usable fallback.
				if (mySeq !== seq) return;
				lastRequestedKey = requestKey;
				failPlain();
			}
		}, 250);
		return () => {
			clearTimeout(timer);
			seq++;
		};
	});

	function syncScroll(event: Event) {
		if (!preEl) return;
		const ta = event.currentTarget as HTMLTextAreaElement;
		preEl.scrollTop = ta.scrollTop;
		preEl.scrollLeft = ta.scrollLeft;
	}

	function handleInput(event: Event) {
		syncScroll(event);
		oninput?.(event);
	}
</script>

<div class="relative min-w-0 focus-within:ring-2 focus-within:ring-emerald-700 focus-within:ring-inset {wrapperClass}">
	<pre
		bind:this={preEl}
		aria-hidden="true"
		class="absolute inset-0 overflow-hidden {metrics} text-neutral-900 dark:text-neutral-100"
	>{#if showHighlighted && highlighted}{#each highlighted.lines as lineTokens, i}{#if i > 0}{'\n'}{/if}{#each lineTokens as token}{#if token.light}<span class="sw-token" style="--sw-light:{token.light}{token.dark ? ';--sw-dark:' + token.dark : ''}">{token.text}</span>{:else}{token.text}{/if}{/each}{#if lineTokens.length === 0}{' '}{/if}{/each}{:else}{value}{' '}{/if}</pre>
	<textarea
		bind:this={textareaEl}
		bind:value
		{disabled}
		rows={effectiveRows}
		wrap="off"
		spellcheck="false"
		autocomplete="off"
		autocapitalize="off"
		autocorrect="off"
		aria-label={ariaLabel}
		onscroll={syncScroll}
		oninput={handleInput}
		onkeydown={onkeydown}
		class="relative block w-full overflow-auto bg-transparent {metrics} text-transparent caret-neutral-900 selection:bg-emerald-600/30 dark:caret-neutral-100 focus-visible:outline-none disabled:opacity-40 {resizable ? 'resize-y' : ''}"
	></textarea>
</div>

<script lang="ts">
	// Rich say (capability design 3.7.3): markdown-lite subset only.
	// Backtick spans -> <code>, ** spans -> <strong>, lines starting "- " -> bullet list (max 4, checker-enforced).
	// Opt-in links (allowLinks, feedback/why text only): [label](https://...) -> <a>. Say steps never pass
	// allowLinks, so link syntax there stays literal (and the checker rejects it in say fields).
	// \` is an escaped backtick and renders a literal ` (\\ renders \); this is the
	// same odd-backslash rule the content checker counts with, so prose fields can
	// carry a literal backtick without looking like an unmatched code marker.
	// Everything else is literal text. Parsing builds Svelte nodes; raw author text is never rendered with {@html},
	// so lesson JSON cannot inject markup. Unmatched markers degrade to literal text.
	let {
		text,
		class: className = '',
		allowLinks = false
	}: { text: string; class?: string; allowLinks?: boolean } = $props();

	type Seg = { kind: 'text' | 'code' | 'strong' | 'link'; text: string; href?: string; children?: Seg[] };
	type Block = { kind: 'p'; segs: Seg[] } | { kind: 'ul'; items: Seg[][] };

	const HTTPS_URL_RE = /^https:\/\/[^\s"'()<>`]+$/;

	// Scan order at each position keeps the original priority: ** strong, then `code`, then [link](url).
	// So a link inside backticks stays literal code, while a link inside ** works (strong recurses with
	// allowLinks preserved). Link labels parse as inline (strong/code allowed) but never nest another link.
	// A link is recognized only with a non-empty label and a valid https:// URL; anything else is literal text.
	function parseInline(s: string, inStrong = false, links = false): Seg[] {
		// Find the next unescaped backtick: \` and \\ are escape pairs, so a
		// backtick after an even run of backslashes still closes the span.
		const findCodeClose = (from: number): number => {
			for (let j = from; j < s.length; j++) {
				if (s[j] === '\\' && (s[j + 1] === '`' || s[j + 1] === '\\')) {
					j++;
					continue;
				}
				if (s[j] === '`') return j;
			}
			return -1;
		};
		const unescape = (t: string): string => t.replace(/\\([`\\])/g, '$1');
		const segs: Seg[] = [];
		let buf = '';
		const flush = () => {
			if (buf !== '') {
				segs.push({ kind: 'text', text: buf });
				buf = '';
			}
		};
		let i = 0;
		while (i < s.length) {
			if (!inStrong && s.startsWith('**', i)) {
				const close = s.indexOf('**', i + 2);
				if (close !== -1) {
					flush();
					segs.push({ kind: 'strong', text: '', children: parseInline(s.slice(i + 2, close), true, links) });
					i = close + 2;
					continue;
				}
			}
			if (s[i] === '\\' && (s[i + 1] === '`' || s[i + 1] === '\\')) {
				buf += s[i + 1];
				i += 2;
				continue;
			}
			if (s[i] === '`') {
				const close = findCodeClose(i + 1);
				if (close !== -1) {
					flush();
					segs.push({ kind: 'code', text: unescape(s.slice(i + 1, close)) });
					i = close + 1;
					continue;
				}
			}
			if (links && s[i] === '[') {
				const closeBracket = s.indexOf(']', i + 1);
				if (closeBracket > i + 1 && s[closeBracket + 1] === '(') {
					const closeParen = s.indexOf(')', closeBracket + 2);
					if (closeParen !== -1) {
						const url = s.slice(closeBracket + 2, closeParen);
						const label = s.slice(i + 1, closeBracket);
						if (!label.includes('[') && HTTPS_URL_RE.test(url)) {
							flush();
							segs.push({ kind: 'link', text: '', href: url, children: parseInline(label, false, false) });
							i = closeParen + 1;
							continue;
						}
					}
				}
			}
			buf += s[i];
			i++;
		}
		flush();
		return segs;
	}

	const blocks = $derived.by<Block[]>(() => {
		const out: Block[] = [];
		let para: string[] = [];
		let bullets: Seg[][] = [];
		const flushPara = () => {
			if (para.length > 0) {
				out.push({ kind: 'p', segs: parseInline(para.join(' '), false, allowLinks) });
				para = [];
			}
		};
		const flushBullets = () => {
			if (bullets.length > 0) {
				out.push({ kind: 'ul', items: bullets });
				bullets = [];
			}
		};
		for (const line of text.split('\n')) {
			if (line.startsWith('- ')) {
				flushPara();
				bullets.push(parseInline(line.slice(2), false, allowLinks));
			} else if (line.trim() === '') {
				flushPara();
				flushBullets();
			} else {
				flushBullets();
				para.push(line.trim());
			}
		}
		flushPara();
		flushBullets();
		return out;
	});
</script>

{#snippet inline(segs: Seg[])}
	{#each segs as seg}
		{#if seg.kind === 'code'}<code class="rounded-md bg-neutral-200 px-1 py-0.5 font-mono text-[0.9em] dark:bg-neutral-800">{seg.text}</code>{:else if seg.kind === 'strong'}<strong>{@render inline(seg.children ?? [])}</strong>{:else if seg.kind === 'link'}<a href={seg.href} target="_blank" rel="noreferrer" class="rounded-md text-emerald-800 underline dark:text-emerald-300 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none">{@render inline(seg.children ?? [])}</a>{:else}{seg.text}{/if}
	{/each}
{/snippet}

{#each blocks as block}
	{#if block.kind === 'p'}
		<p class={className}>{@render inline(block.segs)}</p>
	{:else}
		<ul class="list-disc space-y-1 pl-5 {className}">
			{#each block.items as item}<li>{@render inline(item)}</li>{/each}
		</ul>
	{/if}
{/each}

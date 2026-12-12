<script lang="ts">
	// Rich say (capability design 3.7.3): markdown-lite subset only.
	// Backtick spans -> <code>, ** spans -> <strong>, lines starting "- " -> bullet list (max 4, checker-enforced).
	// Everything else is literal text. Parsing builds Svelte nodes; raw author text is never rendered with {@html},
	// so lesson JSON cannot inject markup. Unmatched markers degrade to literal text.
	let { text, class: className = '' }: { text: string; class?: string } = $props();

	type Seg = { kind: 'text' | 'code' | 'strong'; text: string; children?: Seg[] };
	type Block = { kind: 'p'; segs: Seg[] } | { kind: 'ul'; items: Seg[][] };

	function parseInline(s: string, inStrong = false): Seg[] {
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
					segs.push({ kind: 'strong', text: '', children: parseInline(s.slice(i + 2, close), true) });
					i = close + 2;
					continue;
				}
			}
			if (s[i] === '`') {
				const close = s.indexOf('`', i + 1);
				if (close !== -1) {
					flush();
					segs.push({ kind: 'code', text: s.slice(i + 1, close) });
					i = close + 1;
					continue;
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
				out.push({ kind: 'p', segs: parseInline(para.join(' ')) });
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
				bullets.push(parseInline(line.slice(2)));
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
		{#if seg.kind === 'code'}<code class="rounded bg-neutral-200 px-1 py-0.5 font-mono text-[0.9em] dark:bg-neutral-800">{seg.text}</code>{:else if seg.kind === 'strong'}<strong>{#each seg.children ?? [] as child}{#if child.kind === 'code'}<code class="rounded bg-neutral-200 px-1 py-0.5 font-mono text-[0.9em] dark:bg-neutral-800">{child.text}</code>{:else}{child.text}{/if}{/each}</strong>{:else}{seg.text}{/if}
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

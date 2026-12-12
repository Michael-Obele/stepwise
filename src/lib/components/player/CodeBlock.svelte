<script lang="ts">
	let { code, lang, highlighted = [] }: { code: string; lang?: string; highlighted?: number[] } = $props();
	const lines = $derived(code.split('\n'));
	const highlightSet = $derived(new Set(highlighted));
</script>

<div class="min-w-0 overflow-x-auto rounded-lg bg-neutral-900">
	<pre aria-label={lang ? lang + ' code' : 'code'} class="min-w-max px-0 py-3 font-mono text-sm leading-6 text-neutral-100">{#each lines as line, i}<span class="flex px-3 {highlightSet.has(i + 1) ? 'bg-amber-300/30 font-semibold text-white ring-1 ring-amber-400 ring-inset' : 'text-neutral-200'}"><span aria-hidden="true" class="mr-3 w-8 shrink-0 text-right text-neutral-500 dark:text-neutral-400 select-none">{i + 1}</span><span>{line || ' '}</span></span>{/each}</pre>
</div>

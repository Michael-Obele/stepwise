<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { TextHighlighter as CliTextHighlighter } from '../fancy/text-highlighter/index.js';

	// CLI-installed component, not a hand copy:
	// bunx shadcn-svelte@latest add https://sv-animations.vercel.app/f/text-highlighter.json
	// Source: https://sv-animations.vercel.app/fancy/text-highlighter
	// This wrapper only gates reduced motion (system setting or the app
	// data-motion override): under reduced motion the text renders plain,
	// with no highlight sweep. Otherwise the installed component sweeps the
	// highlight once when it scrolls into view.
	let {
		children,
		class: className = '',
		highlightColor = 'var(--text-highlight)',
		delay = 0
	}: { children: Snippet; class?: string; highlightColor?: string; delay?: number } = $props();

	let reduced = $state(false);

	onMount(() => {
		try {
			reduced =
				document.documentElement.dataset.motion === 'reduce' ||
				(document.documentElement.dataset.motion !== 'full' &&
					window.matchMedia('(prefers-reduced-motion: reduce)').matches);
		} catch {
			reduced = false;
		}
	});
</script>

{#if reduced}
	<span class={className}>{@render children()}</span>
{:else}
	<CliTextHighlighter
		triggerType="inView"
		{highlightColor}
		class={className}
		transition={{ type: 'spring', duration: 0.9, delay: delay / 1000, bounce: 0 }}
	>
		{@render children()}
	</CliTextHighlighter>
{/if}

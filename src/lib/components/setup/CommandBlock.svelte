<script lang="ts">
	import CheckIcon from '@lucide/svelte/icons/check';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import { onDestroy } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as CodeBlock from '#lib/components/ui/code-block/index.js';
	import type { HighlightedLine } from '#lib/components/hooks/highlighter.js';

	let {
		title,
		code,
		lines,
		wrap = false
	}: { title: string; code: string; lines: HighlightedLine[]; wrap?: boolean } = $props();

	let copied = $state(false);
	let failed = $state(false);
	let buttonEl = $state<HTMLButtonElement | null>(null);
	let timeout: ReturnType<typeof setTimeout> | undefined;

	async function copyCommand(): Promise<void> {
		let ok = false;
		try {
			await navigator.clipboard.writeText(code);
			ok = true;
		} catch {
			const field = document.createElement('textarea');
			field.value = code;
			field.setAttribute('readonly', '');
			field.style.position = 'fixed';
			field.style.top = '0';
			field.style.left = '0';
			field.style.opacity = '0';
			document.body.appendChild(field);
			try {
				field.focus({ preventScroll: true });
				field.setSelectionRange(0, field.value.length);
				ok = document.execCommand('copy');
			} catch {
				ok = false;
			} finally {
				field.remove();
				buttonEl?.focus({ preventScroll: true });
			}
		}
		failed = !ok;
		if (!ok) return;
		copied = true;
		clearTimeout(timeout);
		timeout = setTimeout(() => (copied = false), 2000);
	}

	onDestroy(() => clearTimeout(timeout));
</script>

<CodeBlock.Root class="mt-3 rounded-xl bg-paper dark:bg-surface-card">
	<CodeBlock.Header>
		<CodeBlock.Title>{title}</CodeBlock.Title>
		<CodeBlock.Actions class="opacity-100!">
			<Button
				bind:ref={buttonEl}
				type="button"
				variant="outline"
				onclick={() => void copyCommand()}
				aria-label={copied ? 'Copied' : 'Copy command for ' + title}
				class="min-h-11 gap-1.5 px-3 text-sm font-medium"
			>
				{#if copied}
					<CheckIcon class="size-4" aria-hidden="true" />
					Copied
				{:else}
					<CopyIcon class="size-4" aria-hidden="true" />
					Copy
				{/if}
			</Button>
		</CodeBlock.Actions>
	</CodeBlock.Header>
	<span aria-live="polite" class="sr-only">
		{#if failed}Copy failed. Select the command and copy it by hand.{:else if copied}Copied{/if}
	</span>
	<CodeBlock.Content {wrap} class="dark:bg-surface-panel">
		{#each lines as line, index (index)}
			<CodeBlock.Line code={line} />
		{/each}
	</CodeBlock.Content>
</CodeBlock.Root>

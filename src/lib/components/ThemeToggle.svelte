<script lang="ts">
	import { onMount } from 'svelte';

	type Mode = 'system' | 'light' | 'dark';
	const KEY = 'stepwise-theme';
	const options: { value: Mode; label: string }[] = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	];

	let mode = $state<Mode>('system');

	function storedMode(): Mode {
		try {
			const value = localStorage.getItem(KEY);
			return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
		} catch {
			return 'system';
		}
	}

	function apply(next: Mode) {
		try {
			const dark =
				next === 'dark' ||
				(next === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
			const root = document.documentElement;
			root.classList.toggle('dark', dark);
			root.dataset.theme = dark ? 'dark' : 'light';
		} catch {
			// No DOM (SSR) or blocked storage: keep the default light paint.
		}
	}

	function setMode(next: Mode) {
		mode = next;
		try {
			localStorage.setItem(KEY, next);
		} catch {
			// Storage may be unavailable; the toggle still applies for this page.
		}
		apply(next);
	}

	onMount(() => {
		mode = storedMode();
		apply(mode);
		const query = window.matchMedia('(prefers-color-scheme: dark)');
		const onChange = () => {
			if (mode === 'system') apply(mode);
		};
		query.addEventListener('change', onChange);
		return () => query.removeEventListener('change', onChange);
	});
</script>

<div
	role="group"
	aria-label="Theme"
	class="inline-flex shrink-0 rounded-lg border border-neutral-300 bg-white p-0.5 dark:border-neutral-700 dark:bg-neutral-800"
>
	{#each options as option}
		<button
			type="button"
			aria-pressed={mode === option.value}
			aria-label={option.label + ' theme'}
			onclick={() => setMode(option.value)}
			class="inline-flex min-h-11 items-center rounded-md px-2 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none {mode ===
			option.value
				? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
				: 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'}"
		>{option.label}</button
		>
	{/each}
</div>

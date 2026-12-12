<script lang="ts">
	import { onMount } from 'svelte';
	import ThemeToggle from '../ThemeToggle.svelte';
	import { CenterUnderline } from '../fancy/underline-animation/index.js';

	// Desktop link underlines use the CLI-installed Underline Animation
	// (CenterUnderline):
	// bunx shadcn-svelte@latest add https://sv-animations.vercel.app/f/underline-animation.json
	// Source: https://sv-animations.vercel.app/fancy/underline-animation
	let { landing = true }: { landing?: boolean } = $props();

	const links = $derived([
		{ label: 'How it works', href: (landing ? '' : '/') + '#how' },
		{ label: 'Curriculum', href: (landing ? '' : '/') + '#curriculum' },
		{ label: 'Any language', href: (landing ? '' : '/') + '#any-language' },
		{ label: 'Install', href: '/guide#install' },
		{ label: 'About', href: '/about' },
		{ label: 'Dashboard', href: '/dashboard' }
	]);

	let scrolled = $state(false);
	let menuOpen = $state(false);
	let menuButton = $state<HTMLButtonElement | null>(null);

	function closeMenu(returnFocus: boolean) {
		menuOpen = false;
		if (returnFocus) menuButton?.focus({ preventScroll: true });
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && menuOpen) closeMenu(true);
	}

	onMount(() => {
		const onScroll = () => {
			scrolled = window.scrollY > 8;
		};
		onScroll();
		window.addEventListener('scroll', onScroll, { passive: true });
		return () => window.removeEventListener('scroll', onScroll);
	});
</script>

<svelte:window onkeydown={handleKeydown} />

<header
	class="sticky top-0 z-40 border-b bg-white/80 backdrop-blur transition-[border-color,box-shadow] duration-200 dark:bg-pine-950/80 {scrolled
		? 'border-neutral-300 shadow-[0_8px_24px_rgba(12,35,28,0.12)] dark:border-pine-800'
		: 'border-neutral-200 dark:border-pine-800'}"
>
	<div class="mx-auto flex w-full max-w-6xl items-center gap-2 px-4 py-2">
		<a
			href="/"
			class="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-2 text-base font-semibold focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
			aria-current={landing ? 'page' : undefined}
		>
			<svg aria-hidden="true" viewBox="0 0 24 24" class="size-6 shrink-0">
				<rect x="1" y="1" width="6" height="6" rx="1.5" fill="#047857" />
				<rect x="9" y="1" width="6" height="6" rx="1.5" fill="#10b981" />
				<rect x="17" y="1" width="6" height="6" rx="1.5" fill="#065f46" />
				<rect x="1" y="9" width="6" height="6" rx="1.5" fill="#34d399" />
				<rect x="9" y="9" width="6" height="6" rx="1.5" fill="#047857" />
				<rect x="17" y="9" width="6" height="6" rx="1.5" fill="#10b981" />
				<rect x="1" y="17" width="6" height="6" rx="1.5" fill="#065f46" />
				<rect x="9" y="17" width="6" height="6" rx="1.5" fill="#34d399" />
				<rect x="17" y="17" width="6" height="6" rx="1.5" fill="#047857" />
			</svg>
			Stepwise
		</a>

		<nav aria-label="Site" class="ml-2 hidden items-center gap-1 lg:flex">
			{#each links as link (link.href + link.label)}
				<CenterUnderline
					as="a"
					href={link.href}
					aria-current={!landing && link.href === '/about' ? 'page' : undefined}
					class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-neutral-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-400"
				>{link.label}</CenterUnderline
				>
			{/each}
		</nav>

		<div class="ml-auto flex shrink-0 items-center gap-2">
			<span class="hidden md:inline-flex"><ThemeToggle /></span>
			<a
				href="/learn/go/01-hello"
				class="hidden min-h-11 items-center rounded-full bg-emerald-700 px-4 py-2 text-sm font-medium whitespace-nowrap text-white shadow-sm hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none sm:inline-flex"
			>
				Start lesson 1
			</a>
			<button
				type="button"
				bind:this={menuButton}
				aria-expanded={menuOpen}
				aria-controls="site-mobile-menu"
				aria-label={menuOpen ? 'Close menu' : 'Open menu'}
				onclick={() => (menuOpen = !menuOpen)}
				class="inline-flex size-11 items-center justify-center rounded-lg border border-neutral-300 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 lg:hidden"
			>
				<svg aria-hidden="true" viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
					{#if menuOpen}
						<path d="M6 6l12 12M18 6L6 18" />
					{:else}
						<path d="M4 7h16M4 12h16M4 17h16" />
					{/if}
				</svg>
			</button>
		</div>
	</div>

	{#if menuOpen}
		<div id="site-mobile-menu" class="border-t border-neutral-200 dark:border-pine-800 lg:hidden">
			<nav aria-label="Site mobile" class="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 py-3">
				{#each links as link (link.href + link.label)}
					<a
						href={link.href}
						aria-current={!landing && link.href === '/about' ? 'page' : undefined}
						onclick={() => closeMenu(false)}
						class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-200"
					>{link.label}</a
					>
				{/each}
				<a
					href="/learn/go/01-hello"
					onclick={() => closeMenu(false)}
					class="mt-2 inline-flex min-h-11 items-center justify-center rounded-full bg-emerald-700 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
				>
					Start lesson 1
				</a>
				<div class="mt-3 flex items-center gap-3 px-3 pb-1">
					<span class="text-sm text-neutral-500 dark:text-neutral-400">Theme</span>
					<ThemeToggle />
				</div>
			</nav>
		</div>
	{/if}
</header>


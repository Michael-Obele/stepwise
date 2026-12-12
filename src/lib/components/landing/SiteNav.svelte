<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import MenuIcon from '@lucide/svelte/icons/menu';
	import ThemeToggle from '../ThemeToggle.svelte';
	import * as NavigationMenu from '../ui/navigation-menu/index.js';
	import { navigationMenuTriggerStyle } from '../ui/navigation-menu/navigation-menu-trigger.svelte';
	import * as Sheet from '../ui/sheet/index.js';

	// CLI-installed shadcn-svelte primitives (verified via shadcn-svelte-get,
	// packageManager bun):
	// bun x shadcn-svelte@latest add navigation-menu sheet
	// Docs: https://www.shadcn-svelte.com/docs/components/navigation-menu
	// Docs: https://www.shadcn-svelte.com/docs/components/sheet
	let { tracks = [] }: { tracks?: { id: string; title: string }[] } = $props();

	// Rendered once from the root layout, so current-page state comes from
	// the URL instead of a per-page prop.
	const pathname = $derived(page.url.pathname);
	const landing = $derived(pathname === '/');
	const onGuide = $derived(pathname === '/guide' || pathname.startsWith('/guide/'));

	const sectionLinks = [
		{ label: 'How it works', href: '/#how' },
		{ label: 'Curriculum', href: '/#curriculum' },
		{ label: 'Any language', href: '/#any-language' }
	];
	const guideLinks = [
		{ label: 'Install', href: '/guide#install' },
		{ label: 'Downloads', href: '/guide#downloads' },
		{ label: 'Add a language', href: '/guide#import' },
		{ label: 'Companion', href: '/guide#companion' },
		{ label: 'Manual folders', href: '/guide#manual' },
		{ label: 'Progress', href: '/guide#progress' },
		{ label: 'Build with AI', href: '/guide#build-with-ai' },
		{ label: 'Troubleshooting', href: '/guide#troubleshooting' }
	];
	const learnLinks = [
		{ label: 'Install', href: '/guide#install' },
		{ label: 'About', href: '/about' },
		{ label: 'Dashboard', href: '/dashboard' }
	];

	let scrolled = $state(false);
	let sheetOpen = $state(false);

	onMount(() => {
		const onScroll = () => {
			scrolled = window.scrollY > 8;
		};
		onScroll();
		window.addEventListener('scroll', onScroll, { passive: true });
		return () => window.removeEventListener('scroll', onScroll);
	});
</script>

<header
	class="sticky top-0 z-40 border-b bg-white/80 backdrop-blur transition-[border-color,box-shadow] duration-200 dark:bg-pine-950/80 {scrolled
		? 'border-neutral-300 shadow-[0_8px_24px_rgba(12,35,28,0.12)] dark:border-pine-800'
		: 'border-neutral-200 dark:border-pine-800'}"
>
	<div class="mx-auto flex h-14 w-full max-w-6xl items-center gap-2 px-4">
		<a
			href="/"
			class="inline-flex shrink-0 items-center gap-2 rounded-lg px-1.5 py-1.5 text-base font-semibold focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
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

		<NavigationMenu.Root
			viewport={false}
			aria-label="Site"
			class="ml-1 hidden max-w-none flex-none justify-start md:flex"
		>
			<NavigationMenu.List class="gap-1">
				{#each sectionLinks as link (link.href)}
					<NavigationMenu.Item>
						<NavigationMenu.Link
							href={link.href}
							class={navigationMenuTriggerStyle({ class: 'h-8 px-2.5' })}
						>
							{link.label}
						</NavigationMenu.Link>
					</NavigationMenu.Item>
				{/each}
				<NavigationMenu.Item>
					<NavigationMenu.Trigger class="h-8 px-2.5">Learn</NavigationMenu.Trigger>
					<NavigationMenu.Content class="z-50 md:w-56">
						<ul class="flex flex-col gap-0.5">
							{#each tracks as track (track.id)}
								<li>
									<NavigationMenu.Link href={'/' + track.id} class="w-full px-2 py-1.5">
										{track.title}
									</NavigationMenu.Link>
								</li>
							{/each}
							<li aria-hidden="true" class="my-1 border-t border-neutral-200 dark:border-pine-800"></li>
							{#each learnLinks as link (link.href)}
								<li>
									<NavigationMenu.Link
										href={link.href}
										aria-current={link.href === '/about' && pathname === '/about' ? 'page' : undefined}
										class="w-full px-2 py-1.5"
									>
										{link.label}
									</NavigationMenu.Link>
								</li>
							{/each}
						</ul>
					</NavigationMenu.Content>
				</NavigationMenu.Item>
			</NavigationMenu.List>
		</NavigationMenu.Root>

		<div class="ml-auto flex shrink-0 items-center gap-2">
			<span class="hidden items-center md:inline-flex [&_button]:min-h-7 [&_button]:px-1.5">
				<ThemeToggle />
			</span>
			<a
				href="/learn/go/01-hello"
				class="hidden h-9 items-center rounded-full bg-emerald-700 px-3.5 text-sm font-medium whitespace-nowrap text-white shadow-sm hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none md:inline-flex"
			>
				Start lesson 1
			</a>

			<Sheet.Root bind:open={sheetOpen}>
				<Sheet.Trigger
					aria-label="Open menu"
					class="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-neutral-300 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none [-webkit-tap-highlight-color:transparent] md:hidden dark:border-pine-800"
				>
					<MenuIcon class="size-5" aria-hidden="true" />
					<span class="sr-only">Open menu</span>
				</Sheet.Trigger>
				<Sheet.Content side="right" class="w-[85vw] max-w-72 gap-0 overscroll-contain p-0">
					<Sheet.Header
						class="border-b border-neutral-200 px-4 py-3 text-left dark:border-pine-800"
					>
						<Sheet.Title>Menu</Sheet.Title>
						<Sheet.Description class="sr-only">Site navigation links and theme.</Sheet.Description>
					</Sheet.Header>
					<nav
						aria-label="Site mobile"
						class="flex flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-3 py-3"
					>
						{#each sectionLinks as link (link.href)}
							<a
								href={link.href}
								onclick={() => (sheetOpen = false)}
								class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-200"
							>
								{link.label}
							</a>
						{/each}

						{#if tracks.length > 0}
							<p
								class="px-3 pt-4 pb-1 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300"
							>
								Tracks
							</p>
							{#each tracks as track (track.id)}
								<a
									href={'/' + track.id}
									onclick={() => (sheetOpen = false)}
									class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-200"
								>
									{track.title}
								</a>
							{/each}
						{/if}

						<p
							class="px-3 pt-4 pb-1 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300"
						>
							Learn
						</p>
						{#each learnLinks as link (link.href)}
							<a
								href={link.href}
								aria-current={link.href === '/about' && pathname === '/about' ? 'page' : undefined}
								onclick={() => (sheetOpen = false)}
								class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-200"
							>
								{link.label}
							</a>
						{/each}

						{#if onGuide}
							<p
								class="px-3 pt-4 pb-1 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300"
							>
								Guide sections
							</p>
							{#each guideLinks as link (link.href)}
								<a
									href={link.href}
									onclick={() => (sheetOpen = false)}
									class="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-200"
								>
									{link.label}
								</a>
							{/each}
						{/if}

						<div class="mt-4 flex items-center justify-between gap-3 px-3 pb-1">
							<span class="text-sm text-neutral-500 dark:text-neutral-400">Theme</span>
							<ThemeToggle />
						</div>
					</nav>
					<Sheet.Footer
						class="border-t border-neutral-200 px-4 py-3 dark:border-pine-800"
					>
						<a
							href="/learn/go/01-hello"
							onclick={() => (sheetOpen = false)}
							class="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-emerald-700 px-4 py-2 font-medium text-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none"
						>
							Start lesson 1
						</a>
					</Sheet.Footer>
				</Sheet.Content>
			</Sheet.Root>
		</div>
	</div>
</header>

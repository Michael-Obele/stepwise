<script lang="ts">
	import { onMount } from 'svelte';
	import { cn } from '#lib/utils.js';
	import { page } from '$app/state';
	import MenuIcon from '@lucide/svelte/icons/menu';
	import ThemeToggle from '../ThemeToggle.svelte';
	import { companionStatus, companionStatusDotClass, companionStatusPhrase, ensureCompanionStatusPolling } from '../../runner/companionStatus.svelte';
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
	const companionAriaLabel = $derived(
		companionStatus.kind === 'ok'
			? 'Companion connected. Open companion settings'
			: 'Companion not connected. Open companion settings'
	);

	const sectionLinks = [
		{ label: 'Any language', href: '/#any-language' },
		{ label: 'How it works', href: '/#how' },
		{ label: 'Curriculum', href: '/#curriculum' }
	];
	const guideLinks = [
		{ label: 'Install', href: '/guide#install' },
		{ label: 'Downloads', href: '/guide#downloads' },
		{ label: 'Add a language', href: '/guide#import' },
		{ label: 'Toolchains', href: '/guide#toolchains' },
		{ label: 'Companion', href: '/guide#companion' },
		{ label: 'Manual folders', href: '/guide#manual' },
		{ label: 'Progress', href: '/guide#progress' },
		{ label: 'Build with AI', href: '/guide#build-with-ai' },
		{ label: 'Troubleshooting', href: '/guide#troubleshooting' }
	];
	// Top-level pages, in the same order on desktop and in the sheet.
	// Guide replaces the old Install entry: Install is a section of
	// the guide; Guide is the page itself.
	const pageLinks = [
		{ label: 'About', href: '/about' },
		{ label: 'Guide', href: '/guide' },
		{ label: 'Dashboard', href: '/dashboard' }
	];

	// Active-link pill (current page/section must be visible in every nav
	// surface; never colour alone, so every pill is paired with
	// aria-current). Light: emerald-800 #065f46 on emerald-50 #ecfdf5 =
	// 7.29:1. Dark: emerald-200 #a7f3d0 on pine-800 #1d3a2f = 9.64:1.
	const ACTIVE_PILL =
		'rounded-full bg-emerald-50 font-medium text-emerald-800 hover:bg-emerald-50 hover:text-emerald-800 dark:bg-pine-800 dark:text-emerald-200 dark:hover:bg-pine-800 dark:hover:text-emerald-200';
	const LANDING_SECTION_IDS = ['how', 'curriculum', 'any-language'];
	const GUIDE_SECTION_IDS = [
		'install',
		'downloads',
		'import',
		'toolchains',
		'companion',
		'manual',
		'progress',
		'build-with-ai',
		'troubleshooting'
	];

	// Learn trigger counts as active when any route inside it is current.
	// The trigger itself carries no aria-current: it is a menu button, not
	// a link, and the item inside the open menu carries aria-current.
	const learnActive = $derived(
		pathname === '/guide' ||
			pathname === '/about' ||
			pathname === '/dashboard' ||
			tracks.some((track) => pathname === '/' + track.id)
	);
	// At lg the trigger reads Tracks and holds track links only, so it
	// counts active only on a track page; the visible page links carry
	// their own pill there. Below lg the Learn trigger (see desktop
	// menu) keeps the wider learnActive above.
	const tracksActive = $derived(tracks.some((track) => pathname === '/' + track.id));

	function sectionIdFromHref(href: string): string {
		return href.split('#')[1] ?? '';
	}
	function isExactRouteActive(href: string): boolean {
		return pathname === href.split('#')[0];
	}

	let activeAnchor = $state<string | null>(null);
	let activeGuideSection = $state<string | null>(null);

	function isAnchorActive(href: string): boolean {
		return landing && activeAnchor === sectionIdFromHref(href);
	}
	function sheetLinkClass(active: boolean): string {
		return cn(
			'inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:text-neutral-200',
			active && ACTIVE_PILL
		);
	}
	function observeSections(
		ids: string[],
		lineY: number,
		setActive: (id: string) => void
	): () => void {
		const onEntries: IntersectionObserverCallback = (entries) => {
			// 1px activation line just under the sticky bars: only a
			// section crossing that line reports isIntersecting.
			// Exits are ignored, so the last active section stays
			// highlighted across gaps between sections. If several
			// intersect in one callback, the one with the greatest
			// top at or above the line wins, else the first.
			const intersecting = entries.filter((entry) => entry.isIntersecting);
			if (intersecting.length === 0) return;
			const byTopDesc = [...intersecting].sort(
				(a, b) => b.boundingClientRect.top - a.boundingClientRect.top
			);
			const winner =
				byTopDesc.find((entry) => entry.boundingClientRect.top <= lineY) ?? intersecting[0];
			if (winner) setActive(winner.target.id);
		};
		// CSS calc inside rootMargin is not reliably accepted, so build
		// the 1px band (lineY..lineY+1) in plain pixels from the
		// current viewport height, and recreate the observer on resize.
		let observer: IntersectionObserver | undefined;
		const start = () => {
			observer?.disconnect();
			const margin = `-${lineY}px 0px ${-(window.innerHeight - lineY - 1)}px 0px`;
			observer = new IntersectionObserver(onEntries, { rootMargin: margin, threshold: 0 });
			for (const id of ids) {
				const el = document.getElementById(id);
				if (el) observer.observe(el);
			}
		};
		start();
		window.addEventListener('resize', start);
		return () => {
			window.removeEventListener('resize', start);
			observer?.disconnect();
		};
	}

	// Landing scroll-spy (pathname '/' only): landing sections rest at
	// scroll-mt-24 (96px) below the viewport top when anchored, which is
	// below the 56px SiteNav, so the 1px activation line sits at
	// 120-121px, just below that resting top (same line as the guide).
	$effect(() => {
		if (!landing) {
			activeAnchor = null;
			return;
		}
		const initial = window.location.hash.replace(/^#/, '');
		activeAnchor = LANDING_SECTION_IDS.includes(initial) ? initial : null;
		return observeSections(LANDING_SECTION_IDS, 120, (id) => (activeAnchor = id));
	});

	// Guide scroll-spy for the mobile sheet guide rows (pathname '/guide'):
	// 56px SiteNav plus the sticky guide subnav row is about 120px, so
	// the 1px activation line sits at 120-121px, just under both bars.
	$effect(() => {
		if (!onGuide) {
			activeGuideSection = null;
			return;
		}
		const initial = window.location.hash.replace(/^#/, '');
		activeGuideSection = GUIDE_SECTION_IDS.includes(initial) ? initial : null;
		return observeSections(GUIDE_SECTION_IDS, 120, (id) => (activeGuideSection = id));
	});

	let scrolled = $state(false);
	let sheetOpen = $state(false);

	onMount(() => {
		ensureCompanionStatusPolling();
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
			class={`inline-flex min-h-11 shrink-0 items-center gap-2 text-base font-semibold focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none ${landing ? 'rounded-full bg-emerald-50 px-3 text-emerald-800 dark:bg-pine-800 dark:text-emerald-200' : 'rounded-lg px-1.5'}`}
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
					<!-- Curriculum joins the visible anchors at lg; below lg it lives in the Learn menu. Any language and How it works stay visible from md, mirroring landing-page DOM order. -->
					<NavigationMenu.Item class={link.href === '/#curriculum' ? 'hidden lg:block' : undefined}>
						<NavigationMenu.Link
							href={link.href}
							aria-current={isAnchorActive(link.href) ? 'true' : undefined}
							onclick={() => {
								activeAnchor = sectionIdFromHref(link.href);
							}}
							class={navigationMenuTriggerStyle({
								class: cn('min-h-11 px-2', isAnchorActive(link.href) && ACTIVE_PILL)
							})}
						>
							{link.label}
						</NavigationMenu.Link>
					</NavigationMenu.Item>
				{/each}
				<!-- Below lg (md only): one Learn menu holds every destination the
				     bar cannot show at this width, in labelled groups. -->
				<NavigationMenu.Item class="lg:hidden">
					<NavigationMenu.Trigger class={cn('min-h-11 px-2', learnActive && ACTIVE_PILL)}>Learn</NavigationMenu.Trigger>
					<NavigationMenu.Content class="z-50 md:w-56">
						<ul class="flex flex-col gap-0.5">
							<li class="px-2 pt-1 pb-1 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">On this page</li>
							<li>
								<NavigationMenu.Link
									href="/#curriculum"
									aria-current={isAnchorActive('/#curriculum') ? 'true' : undefined}
									onclick={() => {
										activeAnchor = sectionIdFromHref('/#curriculum');
									}}
									class={cn('w-full px-2 py-1.5', isAnchorActive('/#curriculum') && ACTIVE_PILL)}
								>
									Curriculum
								</NavigationMenu.Link>
							</li>
							<li aria-hidden="true" class="my-1 border-t border-neutral-200 dark:border-pine-800"></li>
							<li class="px-2 pt-1 pb-1 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Tracks</li>
							{#each tracks as track (track.id)}
								<li>
									<NavigationMenu.Link
										href={'/' + track.id}
										aria-current={pathname === '/' + track.id ? 'page' : undefined}
										class={cn('w-full px-2 py-1.5', pathname === '/' + track.id && ACTIVE_PILL)}
									>
										{track.title}
									</NavigationMenu.Link>
								</li>
							{/each}
							<li aria-hidden="true" class="my-1 border-t border-neutral-200 dark:border-pine-800"></li>
							<li class="px-2 pt-1 pb-1 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Pages</li>
							{#each pageLinks as link (link.href)}
								<li>
									<NavigationMenu.Link
										href={link.href}
										aria-current={isExactRouteActive(link.href) ? 'page' : undefined}
										class={cn('w-full px-2 py-1.5', isExactRouteActive(link.href) && ACTIVE_PILL)}
									>
										{link.label}
									</NavigationMenu.Link>
								</li>
							{/each}
						</ul>
					</NavigationMenu.Content>
				</NavigationMenu.Item>
				<!-- At lg: Tracks holds track links only; the top-level pages are visible links, so no destination is buried. -->
				<NavigationMenu.Item class="hidden lg:block">
					<NavigationMenu.Trigger class={cn('min-h-11 px-2', tracksActive && ACTIVE_PILL)}>Tracks</NavigationMenu.Trigger>
					<NavigationMenu.Content class="z-50 md:w-56">
						<ul class="flex flex-col gap-0.5">
							{#each tracks as track (track.id)}
								<li>
									<NavigationMenu.Link
										href={'/' + track.id}
										aria-current={pathname === '/' + track.id ? 'page' : undefined}
										class={cn('w-full px-2 py-1.5', pathname === '/' + track.id && ACTIVE_PILL)}
									>
										{track.title}
									</NavigationMenu.Link>
								</li>
							{/each}
						</ul>
					</NavigationMenu.Content>
				</NavigationMenu.Item>
				{#each pageLinks as link (link.href)}
					<NavigationMenu.Item class="hidden lg:block">
						<NavigationMenu.Link
							href={link.href}
							aria-current={isExactRouteActive(link.href) ? 'page' : undefined}
							class={navigationMenuTriggerStyle({
								class: cn('min-h-11 px-2', isExactRouteActive(link.href) && ACTIVE_PILL)
							})}
						>
							{link.label}
						</NavigationMenu.Link>
					</NavigationMenu.Item>
				{/each}
			</NavigationMenu.List>
		</NavigationMenu.Root>

		<div class="ml-auto flex shrink-0 items-center gap-2">
			<a
				href="/dashboard#companion-settings"
				aria-label={companionAriaLabel}
				class="inline-flex min-h-11 items-center gap-2 rounded-full border border-neutral-300 px-3 text-sm font-medium text-neutral-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-pine-800 dark:text-neutral-200"
			>
				<span aria-hidden="true" class={`size-2.5 shrink-0 rounded-full ${companionStatusDotClass(companionStatus.kind)}`}></span>
				<span class="hidden sm:inline">Companion</span>
			</a>
			<span class="hidden items-center md:inline-flex [&_button]:min-h-11 [&_button]:px-1.5">
				<ThemeToggle />
			</span>
			<a
				href="/learn/go/01-hello"
				class="hidden min-h-11 items-center rounded-full bg-emerald-700 px-3.5 text-sm font-medium whitespace-nowrap text-white shadow-sm hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 focus-visible:outline-none md:inline-flex"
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
						<a
							href="/dashboard#companion-settings"
							aria-label={companionAriaLabel}
							onclick={() => (sheetOpen = false)}
							class={`${sheetLinkClass(false)} gap-2`}
						>
							<span aria-hidden="true" class={`size-2.5 shrink-0 rounded-full ${companionStatusDotClass(companionStatus.kind)}`}></span>
							<span>Companion: {companionStatusPhrase(companionStatus.kind)}</span>
						</a>
						{#each sectionLinks as link (link.href)}
							<a
								href={link.href}
								aria-current={isAnchorActive(link.href) ? 'true' : undefined}
								onclick={() => {
									sheetOpen = false;
									activeAnchor = sectionIdFromHref(link.href);
								}}
								class={sheetLinkClass(isAnchorActive(link.href))}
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
									aria-current={pathname === '/' + track.id ? 'page' : undefined}
									onclick={() => (sheetOpen = false)}
									class={sheetLinkClass(pathname === '/' + track.id)}
								>
									{track.title}
								</a>
							{/each}
						{/if}

						<p
							class="px-3 pt-4 pb-1 text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300"
						>
							Pages
						</p>
						{#each pageLinks as link (link.href)}
							<a
								href={link.href}
								aria-current={isExactRouteActive(link.href) ? 'page' : undefined}
								onclick={() => (sheetOpen = false)}
								class={sheetLinkClass(isExactRouteActive(link.href))}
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
									aria-current={activeGuideSection === sectionIdFromHref(link.href) ? 'true' : undefined}
									onclick={() => {
										sheetOpen = false;
										activeGuideSection = sectionIdFromHref(link.href);
									}}
									class={sheetLinkClass(activeGuideSection === sectionIdFromHref(link.href))}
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

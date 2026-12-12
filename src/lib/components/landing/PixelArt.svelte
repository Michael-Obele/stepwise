<script lang="ts">
	import { PixelateSvgFilter } from '../fancy/pixelate-svg-filter/index.js';

	// The SVG filter definition is the CLI-installed Pixelate SVG Filter:
	// bunx shadcn-svelte@latest add https://sv-animations.vercel.app/f/pixelate-svg-filter.json
	// Source: https://sv-animations.vercel.app/fancy/pixelate-svg-filter
	// The scene below is Stepwise artwork (a code window). The filter is
	// applied only while the card is hovered or focused, so the scene stays
	// crisp at rest. The source docs note Safari is not supported for this
	// filter, so it is never the only carrier of meaning here. This page uses
	// one instance, so the fixed filter id is unique per page.
	let { pixelSize = 12 }: { pixelSize?: number } = $props();

	let pixelated = $state(false);
	const filterId = 'stepwise-pixelate-filter';
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	tabindex="0"
	role="img"
	aria-label="Decorative pixel artwork of a code window. Hover or tab to this picture and it breaks into pixels."
	onmouseenter={() => (pixelated = true)}
	onmouseleave={() => (pixelated = false)}
	onfocus={() => (pixelated = true)}
	onblur={() => (pixelated = false)}
	class="rounded-3xl border border-neutral-200 bg-white p-2 shadow-sm focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:outline-none dark:border-pine-800 dark:bg-pine-900"
>
	<div class="relative overflow-hidden rounded-2xl">
		<PixelateSvgFilter id={filterId} size={pixelSize} />

		<svg
			aria-hidden="true"
			viewBox="0 0 640 360"
			class="block h-auto w-full transition-[filter] duration-300 ease-out"
			style={pixelated ? 'filter: url(#' + filterId + ')' : 'filter: none'}
		>
			<rect x="0" y="0" width="640" height="360" fill="#0c231c" />
			<rect x="70" y="56" width="500" height="248" rx="16" fill="#faf8f3" />
			<rect x="70" y="56" width="500" height="44" rx="16" fill="#1d3a2f" />
			<rect x="70" y="84" width="500" height="16" fill="#1d3a2f" />
			<circle cx="96" cy="78" r="7" fill="#10b981" />
			<circle cx="118" cy="78" r="7" fill="#d97706" />
			<circle cx="140" cy="78" r="7" fill="#faf8f3" />
			<rect x="88" y="122" width="300" height="14" rx="7" fill="#065f46" />
			<rect x="112" y="148" width="210" height="14" rx="7" fill="#10b981" />
			<rect x="112" y="174" width="260" height="14" rx="7" fill="#047857" />
			<rect x="88" y="200" width="180" height="14" rx="7" fill="#34d399" />
			<rect x="88" y="232" width="330" height="14" rx="7" fill="#1d3a2f" />
			<rect x="112" y="258" width="150" height="14" rx="7" fill="#d97706" />
			<rect x="448" y="122" width="96" height="96" rx="12" fill="#047857" />
			<rect x="466" y="140" width="60" height="12" rx="6" fill="#faf8f3" />
			<rect x="466" y="162" width="42" height="12" rx="6" fill="#a7f3d0" />
			<rect x="466" y="184" width="52" height="12" rx="6" fill="#faf8f3" />
			<rect x="448" y="232" width="20" height="20" fill="#10b981" />
			<rect x="476" y="232" width="20" height="20" fill="#065f46" />
			<rect x="504" y="232" width="20" height="20" fill="#d97706" />
			<text x="88" y="292" font-family="monospace" font-size="16" fill="#065f46">{'> go run .'}</text>
			<rect x="196" y="280" width="12" height="16" fill="#d97706" />
		</svg>
	</div>
	<p class="px-3 pt-3 pb-1 text-xs text-neutral-500 dark:text-neutral-400" aria-hidden="true">
		Hover or tab here. The picture breaks into pixels.
	</p>
	<p class="sr-only">Decorative artwork. It carries no lesson content.</p>
</div>

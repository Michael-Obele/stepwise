// AA remaps for Shiki's github-light / github-dark palettes, measured on the
// surfaces the app actually uses: paper #faf8f3 in light, pine-950 #071613 and
// the raised panel #1d3a2f in dark. One source of truth for both highlighters:
// the server one in highlight.server.ts and the client one in
// components/hooks/highlighter.ts.
export const LIGHT_TOKEN_REMAP: Record<string, string> = {
	'#D73A49': '#BE123C', // keyword/operator red 4.31 -> 5.92
	'#E36209': '#9A4A08', // orange 3.29 -> 5.89
	'#22863A': '#166534', // green 4.36 -> 6.72 (added AA improvement)
	'#6A737D': '#5F6B7A' // comment 4.54 -> 5.11
};

export const DARK_TOKEN_REMAP: Record<string, string> = {
	'#6A737D': '#9AA7B4' // comment 3.85 -> 7.6 on page, 5.0 on raised panel
};

export function safeHttpsUrl(source: string): string | null {
	try {
		const url = new URL(source);
		return url.protocol === 'https:' ? url.href : null;
	} catch {
		return null;
	}
}

export function shortSourceLabel(source: string): string {
	try {
		const url = new URL(source);
		const path = url.pathname.replace(/\/$/, '');
		return path.length > 0 ? url.host + path : url.host;
	} catch {
		return source.replace(/^https?:\/\//, '').replace(/\/$/, '');
	}
}

export function safeSources(sources: readonly string[] | undefined): Array<{ href: string; label: string }> {
	if (!sources) return [];
	const out: Array<{ href: string; label: string }> = [];
	for (const source of sources) {
		const href = safeHttpsUrl(source);
		if (href !== null) out.push({ href, label: shortSourceLabel(source) });
	}
	return out;
}

// Old /setup anchors and the page that now owns each one. The hub redirects
// these client side and replaces the history entry, so a redirect cannot
// loop. #start and #read-heading stay on the hub. A value without a hash is
// a page root.
export const MOVED: Record<string, string> = {
	install: '/setup/run#install',
	companion: '/setup/run#companion',
	clone: '/setup/run#clone',
	run: '/setup/run#run',
	'run-code': '/setup/run#run-code',
	manual: '/setup/run#manual',
	'setup-code': '/setup/run#setup-code',
	'setup-code-heading': '/setup/run#setup-code',
	toolchains: '/setup/run#toolchains',
	'start-heading': '/setup/run#start-heading',
	'clone-heading': '/setup/run#clone-heading',
	'run-heading': '/setup/run#run-heading',
	'run-code-heading': '/setup/run#run-code-heading',
	'toolchains-heading': '/setup/run#toolchains-heading',
	'build-with-ai': '/setup/build#build-with-ai',
	'build-with-ai-heading': '/setup/build#build-with-ai-heading',
	'build-ai': '/setup/build#build-ai',
	'build-own-heading': '/setup/build',
	'build-prompt': '/setup/build#build-prompt',
	import: '/setup/build#import',
	'import-heading': '/setup/build#import-heading',
	downloads: '/setup/build#downloads',
	'downloads-heading': '/setup/build#downloads-heading',
	progress: '/setup/help#progress',
	'progress-heading': '/setup/help#progress-heading',
	troubleshooting: '/setup/help#troubleshooting',
	'troubleshooting-heading': '/setup/help#troubleshooting-heading'
};

export function resolveMovedTarget(hash: string): string | null {
	const id = hash.replace(/^#/, '');
	if (!id || id === 'start' || id === 'read-heading') return null;
	const exact = MOVED[id];
	if (exact) return exact;
	if (id.startsWith('trouble-')) return `/setup/help#${id}`;
	if (id.startsWith('toolchain-')) return `/setup/run#${id}`;
	return null;
}

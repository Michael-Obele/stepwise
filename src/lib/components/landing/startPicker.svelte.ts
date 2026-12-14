// Shared open state for the start picker dialog. The dialog itself is
// rendered once inside SiteNav (mounted globally by the root layout);
// the homepage hero and the nav triggers open it through these helpers.
export const startPicker = $state({ open: false });

export function openStartPicker(): void {
	startPicker.open = true;
}

export function closeStartPicker(): void {
	startPicker.open = false;
}

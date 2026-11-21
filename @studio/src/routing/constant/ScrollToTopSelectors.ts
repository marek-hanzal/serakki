/** The Artwork list, Item list and section page viewports reset to the top when their route changes. */
export const ScrollToTopSelectors: ReadonlyArray<string> = [
	'[data-scroll-restoration-id="studio-artwork-list"]',
	'[data-scroll-restoration-id="studio-item-list"]',
	'[data-scroll-restoration-id="studio-section-page"]',
];

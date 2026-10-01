/** Published world props have a matching alpha-preserving mobile WebP rendition. */
export const readMobileArtworkSourceFn = (source: string) =>
	source.startsWith("/media/world/") && source.endsWith(".png")
		? source.replace("/media/world/", "/media/world/mobile/").replace(/\.png$/, ".webp")
		: source;

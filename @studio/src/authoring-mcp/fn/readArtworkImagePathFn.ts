const artworkPreviewPath = /^\/api\/artworks\/([^/]+)\/preview$/u;
const artworkAtlasPath = /^\/api\/artworks\/atlas$/u;

/** Artwork image paths on the MCP listener: one encoded Artwork preview or an atlas. */
export const readArtworkImagePathFn = (pathname: string) => {
	const previewMatch = artworkPreviewPath.exec(pathname);
	if (previewMatch !== null)
		return {
			kind: "preview" as const,
			encodedId: previewMatch[1]!,
		};
	if (artworkAtlasPath.test(pathname))
		return {
			kind: "atlas" as const,
		};
	return undefined;
};

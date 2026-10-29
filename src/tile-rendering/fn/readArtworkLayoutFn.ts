import type { ArtworkShadowVisual } from "~/tile-rendering/type/ArtworkShadowVisual";

/** The same layered tile bounds anchor artwork and both cast-shadow faces. */
export const readArtworkLayoutFn = (
	size: number,
	scale: number,
	layered: boolean,
): ArtworkShadowVisual.Layout => {
	const inset = (size * (1 - scale)) / 2;
	const faceSize = Math.max(1, size - inset * 2);
	const artworkSize = faceSize * (layered ? 0.75 : 1);
	return {
		inset,
		size: artworkSize,
		secondaryInset: inset + faceSize - artworkSize,
	};
};

import { Effect, Random } from "effect";
import type { ScrollArtwork } from "~web/scroll-artwork/type/ScrollArtwork";

/** Random repeats exclude the current source; finite visits advance without consuming randomness. */
export const selectNextScrollArtworkFx = Effect.fn("selectNextScrollArtworkFx")(function* ({
	variants,
	index,
	currentSource,
	repeatRandomly,
}: {
	readonly variants: readonly ScrollArtwork[];
	readonly index: number;
	readonly currentSource: string;
	readonly repeatRandomly: boolean;
}) {
	if (!repeatRandomly) {
		const artwork = variants[index];
		return artwork === undefined
			? undefined
			: {
					index: index + 1,
					artwork,
				};
	}
	const candidates = variants.flatMap((artwork, index) =>
		artwork.source === currentSource
			? []
			: [
					{
						index: index + 1,
						artwork,
					},
				],
	);
	if (candidates.length === 0) return undefined;
	const selected = yield* Random.nextIntBetween(0, candidates.length, {
		halfOpen: true,
	});
	return candidates[selected];
});

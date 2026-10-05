import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import sharp from "sharp";
import { prepareCachedVisualResourceFx } from "./prepareCachedVisualResourceFx";

export namespace preparePackedArtworkFx {
	export interface Props {
		readonly source: string;
		readonly width: number;
		readonly cache?: prepareCachedVisualResourceFx.Cache;
	}
}

/** Original Artwork stays a direct source; only resized bytes need a derived cache entry. */
export const preparePackedArtworkFx = Effect.fn("preparePackedArtworkFx")(function* ({
	source,
	width,
	cache,
}: preparePackedArtworkFx.Props) {
	const input = yield* Effect.tryPromise({
		try: () => readFile(source),
		catch: (cause) => cause,
	});
	const metadata = yield* Effect.tryPromise({
		try: () => sharp(input).metadata(),
		catch: (cause) => cause,
	});
	if (metadata.width !== undefined && metadata.width <= width)
		return {
			source,
			bytes: input.byteLength,
			resized: false,
			cacheHit: false,
		};
	const recipe = {
		width,
		lossless: true,
		chromaSubsampling: "4:4:4",
		effort: 1,
	} as const;
	const encodeFn = (input: Buffer) =>
		sharp(input)
			.resize({
				width,
				withoutEnlargement: true,
			})
			.avif({
				lossless: recipe.lossless,
				chromaSubsampling: recipe.chromaSubsampling,
				effort: recipe.effort,
			})
			.toBuffer();
	if (cache !== undefined) {
		const prepared = yield* prepareCachedVisualResourceFx({
			source: input,
			cache,
			recipe,
			encodeFn,
		});
		return {
			source: prepared.cachePath ?? prepared.body,
			bytes: prepared.bytes,
			resized: true,
			cacheHit: prepared.cacheHit,
		};
	}
	const body = yield* Effect.tryPromise({
		try: () => encodeFn(input),
		catch: (cause) => cause,
	});
	return {
		source: body,
		bytes: body.byteLength,
		resized: true,
		cacheHit: false,
	};
});

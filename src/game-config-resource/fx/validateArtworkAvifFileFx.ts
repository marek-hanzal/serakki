import { Effect } from "effect";
import sharp from "sharp";

import { validateAvifResourceFileFx } from "~/game-config-resource/fx/validateAvifResourceFileFx";

/** Validates the square shape required by one Artwork source without reading its body into JS. */
export const validateArtworkAvifFileFx = Effect.fn("validateArtworkAvifFileFx")(
	(path: string, resourceUid: string) =>
		Effect.gen(function* () {
			const size = yield* validateAvifResourceFileFx(path, resourceUid);
			const metadata = yield* Effect.tryPromise({
				try: () => sharp(path).metadata(),
				catch: (cause) =>
					new Error(`Artwork ${resourceUid} must decode as a square AVIF image.`, {
						cause,
					}),
			});
			if (metadata.width !== metadata.height)
				return yield* Effect.fail(
					new Error(`Artwork ${resourceUid} must be a square AVIF image.`),
				);
			return size;
		}),
);

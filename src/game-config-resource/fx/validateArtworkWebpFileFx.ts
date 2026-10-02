import { Effect } from "effect";
import sharp from "sharp";

import { validateWebpResourceFileFx } from "~/game-config-resource/fx/validateWebpResourceFileFx";

/** Validates the square shape required by one Artwork source without reading its body into JS. */
export const validateArtworkWebpFileFx = Effect.fn("validateArtworkWebpFileFx")(
	(path: string, resourceUid: string) =>
		Effect.gen(function* () {
			const size = yield* validateWebpResourceFileFx(path, resourceUid);
			const metadata = yield* Effect.tryPromise({
				try: () => sharp(path).metadata(),
				catch: (cause) =>
					new Error(`Artwork ${resourceUid} must decode as a square WebP image.`, {
						cause,
					}),
			});
			if (metadata.width !== metadata.height)
				return yield* Effect.fail(
					new Error(`Artwork ${resourceUid} must be a square WebP image.`),
				);
			return size;
		}),
);

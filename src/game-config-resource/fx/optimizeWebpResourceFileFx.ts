import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Effect } from "effect";
import sharp from "sharp";

import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";
import { validateWebpResourceFileFx } from "~/game-config-resource/fx/validateWebpResourceFileFx";

const hashFileFn = async (path: string) => {
	const hash = createHash("sha256");
	for await (const chunk of createReadStream(path)) {
		if (!Buffer.isBuffer(chunk)) throw new TypeError("WebP stream yielded non-binary data.");
		hash.update(chunk);
	}
	return hash.digest("hex");
};

export namespace optimizeWebpResourceFileFx {
	export interface Result {
		readonly changed: boolean;
		readonly originalBytes: number;
		readonly optimizedBytes: number;
		readonly path: string;
	}
}

/** Re-encodes decoded WebP pixels losslessly; never replaces a source with a larger result. */
export const optimizeWebpResourceFileFx = Effect.fn("optimizeWebpResourceFileFx")(
	(source: string, targetPrefix: string, resourceUid: string) =>
		Effect.gen(function* () {
			const originalBytes = yield* validateWebpResourceFileFx(source, resourceUid);
			return yield* Effect.tryPromise({
				try: async (): Promise<optimizeWebpResourceFileFx.Result> => {
					const target = `${targetPrefix}.webp`;
					await pipeline(
						sharp(source, {
							limitInputPixels: VisualResourceLimits.maxPixels,
						}).webp({
							lossless: true,
							exact: true,
							effort: 6,
						}),
						createWriteStream(target, {
							flags: "wx",
						}),
					);
					const optimizedBytes = Number((await stat(target)).size);
					const changed =
						optimizedBytes < originalBytes ||
						(optimizedBytes === originalBytes &&
							(await hashFileFn(source)) !== (await hashFileFn(target)));
					return {
						changed,
						originalBytes,
						optimizedBytes: changed ? optimizedBytes : originalBytes,
						path: changed ? target : source,
					};
				},
				catch: (cause) =>
					new Error(`Resource ${resourceUid} could not be optimized.`, {
						cause,
					}),
			});
		}),
);

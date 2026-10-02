import { stat } from "node:fs/promises";
import { Effect } from "effect";
import sharp from "sharp";

import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";

/** Produces a bounded catalog preview without transporting the authored resource body. */
export const createVisualThumbnailFx = Effect.fn("createVisualThumbnailFx")(
	(source: Uint8Array | string) =>
		Effect.tryPromise({
			try: async () => {
				const size =
					typeof source === "string" ? (await stat(source)).size : source.byteLength;
				if (size > VisualResourceLimits.maxBytes)
					throw new Error("Catalog icon exceeds the visual resource byte limit.");
				const thumbnail = await sharp(source, {
					limitInputPixels: VisualResourceLimits.maxPixels,
				})
					.resize({
						width: 256,
						height: 256,
						fit: "inside",
						withoutEnlargement: true,
					})
					.png()
					.toBuffer();
				return `data:image/png;base64,${thumbnail.toString("base64")}`;
			},
			catch: (cause) => cause,
		}),
);

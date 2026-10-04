import { Effect } from "effect";
import sharp from "sharp";

/** Produces a bounded catalog preview without transporting the authored resource body. */
export const createVisualThumbnailFx = Effect.fn("createVisualThumbnailFx")(
	(source: Uint8Array | string) =>
		Effect.tryPromise({
			try: async () => {
				const thumbnail = await sharp(source)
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

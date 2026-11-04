import { Effect } from "effect";
import type { Texture } from "three/webgpu";
import type { ArtworkBounds } from "~/tile-rendering/type/ArtworkBounds";

/** One CPU read of the decoded albedo; the texture entry retains only four normalized edges. */
export const readArtworkBoundsFx = Effect.fn("readArtworkBoundsFx")((texture: Texture) =>
	Effect.try((): ArtworkBounds => {
		const image: unknown = texture.image;
		if (
			!(image instanceof HTMLImageElement) &&
			!(image instanceof HTMLCanvasElement) &&
			!(typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) &&
			!(typeof OffscreenCanvas !== "undefined" && image instanceof OffscreenCanvas)
		)
			throw new Error("Artwork bounds require a decoded image or canvas.");
		const width = image.width,
			height = image.height;
		const canvas = document.createElement("canvas");
		canvas.width = width;
		canvas.height = height;
		try {
			const context = canvas.getContext("2d", {
				willReadFrequently: true,
			});
			if (context === null) throw new Error("Artwork bounds canvas is unavailable.");
			context.drawImage(image, 0, 0);
			const { data } = context.getImageData(0, 0, width, height);
			let left = width,
				top = height,
				right = 0,
				bottom = 0;
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					// Match the native face's 0.01 alpha cutoff; illumination and optical maps never move it.
					if (data[(y * width + x) * 4 + 3]! < 3) continue;
					left = Math.min(left, x);
					top = Math.min(top, y);
					right = Math.max(right, x + 1);
					bottom = y + 1;
				}
			}
			return right === 0
				? {
						left: 0,
						top: 0,
						right: 1,
						bottom: 1,
					}
				: {
						left: left / width,
						top: top / height,
						right: right / width,
						bottom: bottom / height,
					};
		} finally {
			canvas.width = canvas.height = 0;
		}
	}),
);

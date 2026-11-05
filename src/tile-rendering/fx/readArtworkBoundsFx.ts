import { Effect } from "effect";
import type { Texture } from "three/webgpu";
import type { ArtworkBounds } from "~/tile-rendering/type/ArtworkBounds";

/** Scans decoded alpha in bounded host tasks; the entry retains only four normalized edges. */
export const readArtworkBoundsFx = Effect.fn("readArtworkBoundsFx")((texture: Texture) =>
	Effect.scoped(
		Effect.gen(function* () {
			yield* Effect.sleep(1);
			const image = yield* Effect.try(() => {
				const image: unknown = texture.image;
				if (
					!(image instanceof HTMLImageElement) &&
					!(image instanceof HTMLCanvasElement) &&
					!(typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) &&
					!(typeof OffscreenCanvas !== "undefined" && image instanceof OffscreenCanvas)
				)
					throw new Error("Artwork bounds require a decoded image or canvas.");
				return image;
			});
			const width = image.width,
				height = image.height;
			const canvas = yield* Effect.acquireRelease(
				Effect.sync(() => {
					const canvas = document.createElement("canvas");
					canvas.width = width;
					canvas.height = height;
					return canvas;
				}),
				(canvas) =>
					Effect.sync(() => {
						canvas.width = canvas.height = 0;
					}),
			);
			const context = yield* Effect.try(() => {
				const context = canvas.getContext("2d", {
					willReadFrequently: true,
				});
				if (context === null) throw new Error("Artwork bounds canvas is unavailable.");
				context.drawImage(image, 0, 0);
				return context;
			});
			let left = width,
				top = height,
				right = 0,
				bottom = 0;
			const rows = Math.max(1, Math.floor(65_536 / Math.max(1, width)));
			for (let first = 0; first < height; first += rows) {
				// A Promise microtask alone cannot let Chromium paint or dispatch input.
				yield* Effect.sleep(1);
				const count = Math.min(rows, height - first);
				const { data } = yield* Effect.try(() =>
					context.getImageData(0, first, width, count),
				);
				for (let row = 0; row < count; row++)
					for (let x = 0; x < width; x++) {
						if (data[(row * width + x) * 4 + 3]! < 3) continue;
						left = Math.min(left, x);
						top = Math.min(top, first + row);
						right = Math.max(right, x + 1);
						bottom = first + row + 1;
					}
			}
			return right === 0
				? {
						left: 0,
						top: 0,
						right: 1,
						bottom: 1,
					}
				: ({
						left: left / width,
						top: top / height,
						right: right / width,
						bottom: bottom / height,
					} satisfies ArtworkBounds);
		}),
	),
);

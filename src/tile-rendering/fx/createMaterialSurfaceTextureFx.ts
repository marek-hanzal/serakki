import { Effect } from "effect";
import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from "three/webgpu";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";

/** Packs scalar Artwork data once. Source bitmaps retire before the independent RGB texture escapes. */
export const createMaterialSurfaceTextureFx = Effect.fn("createMaterialSurfaceTextureFx")(
	(material: Pick<ArtworkMaterial, "roughness" | "metallic" | "specular">) =>
		Effect.scoped(
			Effect.gen(function* () {
				const bitmaps = yield* Effect.forEach(
					[
						material.roughness,
						material.metallic,
						material.specular,
					],
					(source) =>
						source === undefined
							? Effect.succeed(undefined)
							: Effect.acquireRelease(
									useMediaUrlFx(source, (url) =>
										Effect.tryPromise(async () => {
											const response = await fetch(url);
											if (!response.ok)
												throw new Error(
													`Material map load failed: ${response.status}`,
												);
											return createImageBitmap(await response.blob(), {
												colorSpaceConversion: "none",
												premultiplyAlpha: "none",
											});
										}),
									),
									(bitmap) => Effect.sync(() => bitmap.close()),
								),
					{
						concurrency: 3,
					},
				);
				return yield* Effect.try(() => {
					const width = Math.max(1, ...bitmaps.map((bitmap) => bitmap?.width ?? 0));
					const height = Math.max(1, ...bitmaps.map((bitmap) => bitmap?.height ?? 0));
					const pixels = new Uint8Array(width * height * 4).fill(255);
					const canvas = document.createElement("canvas");
					canvas.width = width;
					canvas.height = height;
					const context = canvas.getContext("2d", {
						willReadFrequently: true,
					});
					if (context === null) throw new Error("Material map canvas is unavailable.");
					// No map is a unit multiplier. Transparent holes in an assigned map use neutral material data.
					const neutral = [
						0.65,
						0,
						1,
					];
					for (const [channel, bitmap] of bitmaps.entries()) {
						if (bitmap === undefined) continue;
						context.clearRect(0, 0, width, height);
						context.drawImage(bitmap, 0, 0, width, height);
						const source = context.getImageData(0, 0, width, height).data;
						for (let pixel = 0; pixel < pixels.length; pixel += 4) {
							const alpha = source[pixel + 3]! / 255;
							pixels[pixel + channel] = Math.round(
								source[pixel]! * alpha + neutral[channel]! * 255 * (1 - alpha),
							);
						}
					}
					const texture = new DataTexture(
						pixels,
						width,
						height,
						RGBAFormat,
						UnsignedByteType,
					);
					texture.generateMipmaps = false;
					texture.flipY = true;
					texture.minFilter = texture.magFilter = LinearFilter;
					texture.needsUpdate = true;
					return texture;
				});
			}),
		),
);

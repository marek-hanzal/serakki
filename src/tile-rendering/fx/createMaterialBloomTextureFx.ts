import { Effect } from "effect";
import { DataTexture, HalfFloatType, LinearFilter, RGBAFormat } from "three/webgpu";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace createMaterialBloomTextureFx {
	export interface Input {
		readonly silhouette?: MediaUrl;
		readonly emissive?: MediaUrl;
		readonly radius: number;
	}
}

// Three separable box kernels approximate a Gaussian in linear float energy. Each pass
// returns a fresh buffer; transparent pixels and canvas edges contribute zero energy.
const blurFx = Effect.fnUntraced(function* (
	input: Float32Array,
	width: number,
	radius: number,
	vertical: boolean,
) {
	if (radius === 0) return input.slice();
	const output = new Float32Array(input.length);
	const diameter = radius * 2 + 1;
	for (let line = 0; line < width; line++) {
		if (line % Math.max(1, Math.floor(65_536 / width)) === 0) yield* Effect.sleep(1);
		for (let channel = 0; channel < 3; channel++) {
			const origin = (vertical ? line : line * width) * 4 + channel;
			const stride = (vertical ? width : 1) * 4;
			let sum = 0;
			for (let pos = 0; pos <= radius && pos < width; pos++)
				sum += input[origin + pos * stride] ?? 0;
			for (let pos = 0; pos < width; pos++) {
				output[origin + pos * stride] = sum / diameter;
				const leaving = pos - radius,
					entering = pos + radius + 1;
				if (leaving >= 0) sum -= input[origin + leaving * stride] ?? 0;
				if (entering < width) sum += input[origin + entering * stride] ?? 0;
			}
		}
	}
	return output;
});

// Convolved channels are finite in [0,1]. Convert their float32 bits directly,
// retaining subnormal half-float energy from tiny bright regions without per-pixel logarithms.
const halfFn = (bits: number): number => {
	const exponent = (bits >>> 23) & 255;
	if (bits >>> 31 !== 0 || exponent < 102) return 0;
	const mantissa = bits & 0x7fffff;
	if (exponent < 113) {
		const shift = 126 - exponent;
		return ((mantissa | 0x800000) + 2 ** (shift - 1)) >>> shift;
	}
	return ((exponent - 112) << 10) + ((mantissa + 0x1000) >>> 13);
};

/** A bounded, linear RGB convolution shared by every face using this image pair and radius.
 * Tint and strength remain uniforms; moving or fading an Item never recomputes its bloom. */
export const createMaterialBloomTextureFx = Effect.fn("createMaterialBloomTextureFx")(
	(input: createMaterialBloomTextureFx.Input) =>
		Effect.scoped(
			Effect.gen(function* () {
				const bitmaps = yield* Effect.forEach(
					[
						input.silhouette,
						input.emissive,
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
													`Emissive Artwork load failed: ${response.status}`,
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
						concurrency: 2,
					},
				);
				return yield* Effect.gen(function* () {
					yield* Effect.sleep(1);
					const size = 128;
					const padding = Math.ceil(size * input.radius);
					const width = size + padding * 2;
					const canvas = yield* Effect.acquireRelease(
						Effect.try(() => new OffscreenCanvas(width, width)),
						(canvas) =>
							Effect.sync(() => {
								canvas.width = canvas.height = 0;
							}),
					);
					const { base, pixels } = yield* Effect.try(() => {
						const context = canvas.getContext("2d", {
							willReadFrequently: true,
						});
						if (context === null) throw new Error("Cannot prepare material bloom.");
						const albedo = bitmaps[0];
						if (albedo === undefined) {
							context.fillStyle = "white";
							context.fillRect(padding, padding, size, size);
						} else context.drawImage(albedo, padding, padding, size, size);
						const base = context.getImageData(0, 0, width, width);
						context.clearRect(0, 0, width, width);
						const map = bitmaps[1];
						if (map === undefined) {
							context.fillStyle = "white";
							context.fillRect(padding, padding, size, size);
						} else context.drawImage(map, padding, padding, size, size);
						return {
							base,
							pixels: context.getImageData(0, 0, width, width),
						};
					});
					let energy: Float32Array = new Float32Array(pixels.data.length);
					for (let offset = 0; offset < pixels.data.length; offset += 4) {
						if (offset % (65_536 * 4) === 0) yield* Effect.sleep(1);
						const alpha =
							((base.data[offset + 3] ?? 0) / 255) *
							((pixels.data[offset + 3] ?? 0) / 255);
						for (let channel = 0; channel < 3; channel++)
							energy[offset + channel] =
								((pixels.data[offset + channel] ?? 0) / 255) ** 2.2 * alpha;
					}
					const radius = Math.round(padding / 3);
					for (let pass = 0; pass < 3; pass++) {
						yield* Effect.sleep(1);
						energy = yield* blurFx(energy, width, radius, false);
						yield* Effect.sleep(1);
						energy = yield* blurFx(energy, width, radius, true);
					}
					const resource = new Uint16Array(energy.length);
					const bits = new Uint32Array(energy.buffer, energy.byteOffset, energy.length);
					for (let offset = 0; offset < energy.length; offset += 4) {
						if (offset % (65_536 * 4) === 0) yield* Effect.sleep(1);
						for (let channel = 0; channel < 3; channel++)
							resource[offset + channel] = halfFn(bits[offset + channel] ?? 0);
						resource[offset + 3] = 0x3c00;
					}
					const texture = new DataTexture(
						resource,
						width,
						width,
						RGBAFormat,
						HalfFloatType,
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

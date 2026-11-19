import { Effect } from "effect";
import { bakeMaterialPixelsFn } from "~studio/image-processing/fn/bakeMaterialPixelsFn";
import type { MaterialBakeRequest } from "~studio/image-processing/schema/MaterialBakeRequest";
import type { ImageProcessingRequest } from "~studio/image-processing/schema/ImageProcessingRequest";
import type { ImageProcessingOutput } from "~studio/image-processing/schema/ImageProcessingOutput";
import type { MaterialBake } from "~/artwork-material/type/MaterialBake";

/** Shared workers return ordinary images and the few numbers needed to place them. */
export const bakeMaterialImagesFx = Effect.fn("bakeMaterialImagesFx")(function* (
	request: MaterialBakeRequest,
	processImageFx: (
		request: ImageProcessingRequest,
	) => Effect.Effect<ImageProcessingOutput, unknown>,
) {
	const decoded: Partial<Record<MaterialBakeRequest["inputs"][number]["channel"], ImageData>> =
		{};
	for (const { channel, bytes } of request.inputs) {
		const image = yield* processImageFx({
			bytes,
			format: "avif",
			output: "rgba",
		});
		decoded[channel] = {
			data: new Uint8ClampedArray(image.bytes),
			width: image.width,
			height: image.height,
			colorSpace: "srgb",
		};
	}
	if (decoded.albedo === undefined)
		return yield* Effect.fail(new Error("Material bake requires Artwork."));
	const baked = bakeMaterialPixelsFn({
		...decoded,
		albedo: decoded.albedo,
		transmission: request.transmission,
		emissiveRadius: request.emissiveRadius,
		glowRadius: request.glowRadius,
	});
	const textures: Record<string, Uint8Array<ArrayBuffer>> = {};
	for (const [channel, image] of [
		[
			"mask",
			baked.masks.image,
		],
		[
			"surface",
			baked.surface,
		],
		[
			"transmission",
			baked.transmission,
		],
	] as const) {
		if (image === undefined) continue;
		textures[channel] = (yield* processImageFx({
			bytes: Uint8Array.from(image.data),
			format: "rgba",
			output: "avif",
			inputWidth: image.width,
			inputHeight: image.height,
		})).bytes;
	}
	const data: MaterialBake["data"] = {
		alphaBounds: baked.alphaBounds,
		mask: {
			width: baked.masks.contentWidth,
			height: baked.masks.contentHeight,
			padding: baked.masks.padding,
		},
	};
	for (const channel of [
		"bloom",
		"glowBloom",
	] as const) {
		const image = baked[channel];
		if (image === undefined) continue;
		textures[channel] = Uint8Array.from(new Uint8Array(image.data.buffer));
		data[channel] = {
			width: image.width,
			height: image.height,
		};
	}
	return {
		data,
		textures,
	};
});

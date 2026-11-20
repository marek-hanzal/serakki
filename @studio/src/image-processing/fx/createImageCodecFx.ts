import avifDecode, { init as initAvifDecode } from "@jsquash/avif/decode.js";
import avifFactory, { type AVIFModule } from "@jsquash/avif/codec/enc/avif_enc.js";
import { defaultOptions } from "@jsquash/avif/meta.js";
import pngDecode, { init as initPngDecode } from "@jsquash/png/decode.js";
import pngEncode, { init as initPngEncode } from "@jsquash/png/encode.js";
import resize, { initResize } from "@jsquash/resize/index.js";
import webpDecode, { init as initWebp } from "@jsquash/webp/decode.js";
import { Effect } from "effect";
import { match } from "ts-pattern";
import type { ImageCodecFiles } from "../constant/ImageCodecFiles";
import type { ImageProcessingRequest } from "../schema/ImageProcessingRequest";

const avifOptions = Object.freeze({
	...defaultOptions,
	lossless: true,
	quality: 100,
	qualityAlpha: -1,
	subsample: 3,
	bitDepth: 8,
	speed: 8,
});

function imageDataFn(
	data: Uint8ClampedArray<ArrayBuffer>,
	width: number,
	height: number,
): ImageData {
	return {
		data,
		width,
		height,
		colorSpace: "srgb",
	};
}

const isPixelDimensionFn = (dimension: number | undefined): dimension is number =>
	dimension !== undefined && Number.isSafeInteger(dimension) && dimension > 0;

const resizedDimensionsFn = (image: ImageData, request: ImageProcessingRequest) => {
	const width =
		request.width ??
		(request.height === undefined
			? image.width
			: (image.width * request.height) / image.height);
	const height = request.height ?? (image.height * width) / image.width;
	const scale = Math.min(width / image.width, height / image.height, 1);
	return {
		width: Math.max(1, Math.round(image.width * scale)),
		height: Math.max(1, Math.round(image.height * scale)),
	};
};

/**
 * One worker-local codec owner; every host uses these same decode, resize and encode decisions.
 * Import keeps dimensions and straight RGBA (including RGB under zero alpha); AVIF output is
 * lossless 8-bit 4:4:4 with the single-threaded codec. Target dimensions keep aspect ratio and
 * never upscale.
 */
export const createImageCodecFx = Effect.fn("createImageCodecFx")(function* (
	loadWasmFx: (codec: ImageCodecFiles.Codec) => Effect.Effect<Uint8Array<ArrayBuffer>, Error>,
) {
	// wasm-bindgen constructs ImageData in Node as well; no canvas/color conversion participates.
	if (typeof globalThis.ImageData === "undefined")
		Object.defineProperty(globalThis, "ImageData", {
			value: imageDataFn,
			configurable: true,
		});
	const moduleFx = (codec: ImageCodecFiles.Codec) =>
		loadWasmFx(codec).pipe(Effect.map((bytes) => new WebAssembly.Module(bytes)));
	const pngFx = yield* Effect.cached(
		moduleFx("png").pipe(
			Effect.flatMap((module) =>
				Effect.tryPromise(async () => {
					await initPngDecode(module);
					await initPngEncode(module);
				}),
			),
		),
	);
	const webpFx = yield* Effect.cached(
		loadWasmFx("webp").pipe(
			Effect.flatMap((wasmBinary) =>
				Effect.tryPromise(() =>
					initWebp({
						wasmBinary,
					}),
				),
			),
		),
	);
	const avifDecodeFx = yield* Effect.cached(
		loadWasmFx("avifDecode").pipe(
			Effect.flatMap((wasmBinary) =>
				Effect.tryPromise(() =>
					initAvifDecode({
						wasmBinary,
					}),
				),
			),
		),
	);
	// The family's public wrapper may choose MT in isolated documents; every host must use ST.
	const avifFx = yield* Effect.cached(
		loadWasmFx("avif").pipe(
			Effect.flatMap((bytes) =>
				Effect.tryPromise(
					async (): Promise<AVIFModule> =>
						avifFactory({
							wasmBinary: bytes,
						}),
				),
			),
		),
	);
	const resizeFx = yield* Effect.cached(
		moduleFx("resize").pipe(
			Effect.flatMap((module) => Effect.tryPromise(() => initResize(module))),
		),
	);
	return Effect.fn("processImageFx")(function* (request: ImageProcessingRequest) {
		const buffer = Uint8Array.from(request.bytes).buffer;
		let image = yield* match(request.format)
			.with("png", () =>
				pngFx.pipe(Effect.andThen(Effect.tryPromise(() => pngDecode(buffer)))),
			)
			.with("webp", () =>
				webpFx.pipe(Effect.andThen(Effect.tryPromise(() => webpDecode(buffer)))),
			)
			.with("avif", () =>
				avifDecodeFx.pipe(Effect.andThen(Effect.tryPromise(() => avifDecode(buffer)))),
			)
			.with("rgba", () =>
				Effect.try(() => {
					const width = request.inputWidth;
					const height = request.inputHeight;
					if (
						!isPixelDimensionFn(width) ||
						!isPixelDimensionFn(height) ||
						buffer.byteLength !== width * height * 4
					)
						throw new Error("Raw image dimensions do not match its RGBA bytes.");
					return imageDataFn(new Uint8ClampedArray(buffer), width, height);
				}),
			)
			.exhaustive();
		if (image === null) return yield* Effect.fail(new Error("Image could not be decoded."));
		if (request.width !== undefined || request.height !== undefined) {
			const invalidWidth = request.width !== undefined && !isPixelDimensionFn(request.width);
			const invalidHeight =
				request.height !== undefined && !isPixelDimensionFn(request.height);
			if (invalidWidth || invalidHeight)
				return yield* Effect.fail(new Error("Image target dimensions are invalid."));
			const dimensions = resizedDimensionsFn(image, request);
			if (dimensions.width !== image.width || dimensions.height !== image.height) {
				yield* resizeFx;
				const input = image;
				image = yield* Effect.tryPromise(() =>
					resize(input, {
						...dimensions,
						method: "lanczos3",
						fitMethod: "stretch",
						premultiply: true,
						linearRGB: true,
					}),
				);
			}
		}
		const output = image;
		const bytes = yield* match(request.output)
			.with("rgba", () => Effect.succeed(new Uint8Array(output.data.buffer)))
			.with("png", () =>
				pngFx.pipe(
					Effect.andThen(
						Effect.tryPromise(async () => new Uint8Array(await pngEncode(output))),
					),
				),
			)
			.with("avif", () =>
				avifFx.pipe(
					Effect.flatMap((codec) =>
						Effect.try(() => {
							const encoded = codec.encode(
								new Uint8Array(output.data.buffer),
								output.width,
								output.height,
								avifOptions,
							);
							if (encoded === null)
								throw new Error("Image could not be encoded as lossless AVIF.");
							return Uint8Array.from(encoded);
						}),
					),
				),
			)
			.exhaustive();
		return {
			bytes,
			width: image.width,
			height: image.height,
		};
	});
});

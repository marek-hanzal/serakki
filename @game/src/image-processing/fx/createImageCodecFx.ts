import avifDecode, { init as initAvifDecode } from "@jsquash/avif/decode.js";
import avifFactory, { type AVIFModule } from "@jsquash/avif/codec/enc/avif_enc.js";
import { defaultOptions } from "@jsquash/avif/meta.js";
import jpegEncode, { init as initJpeg } from "@jsquash/jpeg/encode.js";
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
	if (request.fit === "cover")
		return {
			width: Math.max(1, Math.round(width)),
			height: Math.max(1, Math.round(height)),
		};
	const scale = Math.min(
		width / image.width,
		height / image.height,
		request.fit === "contain" ? Infinity : 1,
	);
	return {
		width: Math.max(1, Math.round(image.width * scale)),
		height: Math.max(1, Math.round(image.height * scale)),
	};
};

const backgroundImageFn = (image: ImageData, request: ImageProcessingRequest): ImageData => {
	const width = request.fit === "contain" ? (request.width ?? image.width) : image.width;
	const height = request.fit === "contain" ? (request.height ?? image.height) : image.height;
	const background = request.background ?? [
		0,
		0,
		0,
		0,
	];
	const data = new Uint8ClampedArray(width * height * 4);
	for (let index = 0; index < data.length; index += 4) data.set(background, index);
	const left = Math.floor((width - image.width) / 2);
	const top = Math.floor((height - image.height) / 2);
	for (let y = 0; y < image.height; y++)
		for (let x = 0; x < image.width; x++) {
			const source = (y * image.width + x) * 4;
			const target = ((top + y) * width + left + x) * 4;
			const alpha = image.data[source + 3] / 255;
			const outputAlpha = alpha + (background[3] / 255) * (1 - alpha);
			for (let channel = 0; channel < 3; channel++)
				data[target + channel] =
					outputAlpha === 0
						? image.data[source + channel]
						: (image.data[source + channel] * alpha +
								background[channel] * (background[3] / 255) * (1 - alpha)) /
							outputAlpha;
			data[target + 3] = outputAlpha * 255;
		}
	return imageDataFn(data, width, height);
};

/** One worker-local codec owner; every host uses these same decode, resize and encode decisions. */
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
	const jpegFx = yield* Effect.cached(
		loadWasmFx("jpeg").pipe(
			Effect.flatMap((wasmBinary) =>
				Effect.tryPromise(() =>
					initJpeg({
						wasmBinary,
					}),
				),
			),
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
						fitMethod: request.fit === "cover" ? "contain" : "stretch",
						premultiply: true,
						linearRGB: true,
					}),
				);
			}
		}
		if (request.fit === "contain" || request.background !== undefined)
			image = backgroundImageFn(image, request);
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
			.with("jpeg", () =>
				jpegFx.pipe(
					Effect.andThen(
						Effect.tryPromise(
							async () =>
								new Uint8Array(
									await jpegEncode(output, {
										quality: 86,
									}),
								),
						),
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

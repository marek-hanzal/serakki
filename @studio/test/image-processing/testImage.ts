import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import { createImageCodecFx } from "~studio/image-processing/fx/createImageCodecFx";
import { ImageCodecFiles } from "~studio/image-processing/constant/ImageCodecFiles";

// Fixtures share a worker-local codec; OS worker lifecycle is verified at its own boundary.
const codecFx = Effect.runSync(
	Effect.cached(
		createImageCodecFx((codec) =>
			Effect.tryPromise({
				try: async () =>
					Uint8Array.from(
						await readFile(new URL(import.meta.resolve(ImageCodecFiles[codec]))),
					),
				catch: (cause) =>
					new Error(`Fixture image codec ${codec} could not load.`, {
						cause,
					}),
			}),
		),
	),
);

export const createTestImage = async ({
	width,
	height,
	format = "avif",
	pixels,
	color = [
		255,
		0,
		0,
		255,
	],
}: {
	width: number;
	height: number;
	format?: "png" | "avif";
	pixels?: Uint8Array;
	color?: readonly [
		number,
		number,
		number,
		number,
	];
}) => {
	const rgba =
		pixels ??
		Uint8Array.from(
			{
				length: width * height * 4,
			},
			(_, index) => color[index % 4]!,
		);
	const result = await Effect.runPromise(
		codecFx.pipe(
			Effect.flatMap((processFx) =>
				processFx({
					bytes: Uint8Array.from(rgba),
					format: "rgba",
					inputWidth: width,
					inputHeight: height,
					output: format,
				}),
			),
		),
	);
	return Buffer.from(result.bytes);
};

export const readTestImage = async (
	input: Uint8Array | string,
	format: "png" | "webp" | "avif" = "avif",
) => {
	const bytes = typeof input === "string" ? await readFile(input) : input;
	const result = await Effect.runPromise(
		codecFx.pipe(
			Effect.flatMap((processFx) =>
				processFx({
					bytes: Uint8Array.from(bytes),
					format,
					output: "rgba",
				}),
			),
		),
	);
	return {
		...result,
		bytes: Buffer.from(result.bytes),
	};
};

// Tiny lossless WebP fixtures retain RGB under zero alpha, which lossy encoders discard.
export const alphaWebp = Buffer.from(
	"UklGRk4AAABXRUJQVlA4TEEAAAAvAkAAEC+gIAABNCcmMMQxRAIknaeMdYMTTHbCbCOTTf589j4bgkka+jw6fIvCfUFbjOV+CwQClLFiiyEi+h/vAAA=",
	"base64",
);
export const squareWebp = Buffer.from(
	"UklGRj4AAABXRUJQVlA4TDIAAAAvAUAAEB8gJCBjXZZlQgIydkKWrSMQSEwm2Z8mCAEJkeeeMS1myVkOKEjbgEXdjeh/5A==",
	"base64",
);

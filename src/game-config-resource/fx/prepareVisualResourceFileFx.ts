import { stat } from "node:fs/promises";
import { extname } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";

export namespace prepareVisualResourceFileFx {
	export interface Props {
		readonly source: string;
		readonly target: string;
		readonly uid: string;
		readonly type: "artwork" | "image";
	}
}

/** Only Artwork shape is checked; AVIF filenames retain their source bytes. */
export const prepareVisualResourceFileFx = Effect.fn("prepareVisualResourceFileFx")(function* ({
	source,
	target,
	uid,
	type,
}: prepareVisualResourceFileFx.Props) {
	if (type === "artwork") {
		yield* Effect.tryPromise({
			try: async () => {
				const { width, height } = await sharp(source, {
					limitInputPixels: false,
				}).metadata();
				if (width !== height) throw new Error(`Artwork ${uid} must be square.`);
			},
			catch: (cause) =>
				new Error(`Artwork ${uid} could not be prepared.`, {
					cause,
				}),
		});
	}
	if (extname(source).toLowerCase() === ".avif") {
		const size = yield* Effect.tryPromise({
			try: async () => (await stat(source)).size,
			catch: (cause) =>
				new Error(`Resource ${uid} could not be read.`, {
					cause,
				}),
		});
		return {
			path: source,
			size,
		};
	}
	const result = yield* Effect.tryPromise({
		try: () =>
			sharp(source, {
				limitInputPixels: false,
			})
				.avif({
					lossless: true,
					chromaSubsampling: "4:4:4",
					bitdepth: 8,
					effort: 4,
				})
				.toFile(target),
		catch: (cause) =>
			new Error(`Resource ${uid} could not be converted to lossless AVIF.`, {
				cause,
			}),
	});
	return {
		path: target,
		size: result.size,
	};
});

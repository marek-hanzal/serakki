import { readFile, writeFile } from "node:fs/promises";
import { Effect } from "effect";
import sharp from "sharp";
import { writeCachedVisualResourceFx } from "./writeCachedVisualResourceFx";

export namespace resizeVisualResourceFileFx {
	export interface Props {
		readonly source: string;
		readonly target: string;
		readonly width: number;
		readonly cache?: writeCachedVisualResourceFx.Cache;
	}
}

/** One owned source snapshot supplies metadata, cache identity and output; import owns pixel admission. */
export const resizeVisualResourceFileFx = Effect.fn("resizeVisualResourceFileFx")(function* ({
	source,
	target,
	width,
	cache,
}: resizeVisualResourceFileFx.Props) {
	const input = yield* Effect.tryPromise({
		try: () => readFile(source),
		catch: (cause) => cause,
	});
	const metadata = yield* Effect.tryPromise({
		try: () => sharp(input).metadata(),
		catch: (cause) => cause,
	});
	const copied = metadata.width !== undefined && metadata.width <= width;
	let cacheHit = false;
	let bytes = input.byteLength;
	if (copied) {
		yield* Effect.tryPromise({
			try: () =>
				writeFile(target, input, {
					flag: "wx",
				}),
			catch: (cause) => cause,
		});
	} else {
		const recipe = {
			width,
			lossless: true,
			chromaSubsampling: "4:4:4",
			effort: 1,
		} as const;
		const encodeFn = (input: Buffer) =>
			sharp(input)
				.resize({
					width,
					withoutEnlargement: true,
				})
				.avif({
					lossless: recipe.lossless,
					chromaSubsampling: recipe.chromaSubsampling,
					effort: recipe.effort,
				})
				.toBuffer();
		const result =
			cache !== undefined
				? yield* writeCachedVisualResourceFx({
						source: input,
						target,
						cache,
						recipe,
						encodeFn,
					})
				: yield* Effect.tryPromise({
						try: async () => {
							const output = await encodeFn(input);
							await writeFile(target, output, {
								flag: "wx",
							});
							return {
								cacheHit: false,
								bytes: output.byteLength,
							};
						},
						catch: (cause) => cause,
					});
		cacheHit = result.cacheHit;
		bytes = result.bytes;
	}
	return {
		bytes,
		cacheHit,
		copied,
	};
});

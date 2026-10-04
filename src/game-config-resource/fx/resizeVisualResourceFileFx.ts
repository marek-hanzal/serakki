import { constants } from "node:fs";
import { copyFile, readFile, stat, writeFile } from "node:fs/promises";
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

/** Import owns pixel admission; delivery only reduces width and otherwise preserves exact source bytes. */
export const resizeVisualResourceFileFx = Effect.fn("resizeVisualResourceFileFx")(function* ({
	source,
	target,
	width,
	cache,
}: resizeVisualResourceFileFx.Props) {
	const metadata = yield* Effect.tryPromise({
		try: () => sharp(source).metadata(),
		catch: (cause) => cause,
	});
	const copied = metadata.width !== undefined && metadata.width <= width;
	let cacheHit = false;
	if (copied) {
		yield* Effect.tryPromise({
			try: () => copyFile(source, target, constants.COPYFILE_EXCL),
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
						source,
						target,
						cache,
						recipe,
						encodeFn,
					})
				: yield* Effect.tryPromise({
						try: async () => {
							await writeFile(target, await encodeFn(await readFile(source)), {
								flag: "wx",
							});
							return {
								cacheHit: false,
							};
						},
						catch: (cause) => cause,
					});
		cacheHit = result.cacheHit;
	}
	const bytes = yield* Effect.tryPromise({
		try: async () => (await stat(target)).size,
		catch: (cause) => cause,
	});
	return {
		bytes,
		cacheHit,
		copied,
	};
});

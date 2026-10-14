import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";

export namespace prepareGameArtworkFx {
	export interface Cache {
		readonly directory: string;
	}
	export interface Props {
		readonly source: string;
		readonly width: number;
		readonly cache?: Cache;
	}
	export interface Output {
		readonly source: string | Buffer;
		readonly bytes: number;
		readonly resized: boolean;
		readonly cacheHit: boolean;
	}
}

/** Source bytes alone own the disposable cache key; changing conversion rules clears the cache. */
export const prepareGameArtworkFx = Effect.fn("prepareGameArtworkFx")(
	({ source, width, cache }: prepareGameArtworkFx.Props) =>
		Effect.tryPromise({
			try: async (): Promise<prepareGameArtworkFx.Output> => {
				const input = await readFile(source);
				const key = createHash("sha256").update(input).digest("hex");
				const cached =
					cache === undefined ? undefined : join(cache.directory, `${key}.avif`);
				const original =
					cache === undefined ? undefined : join(cache.directory, `${key}.original`);
				if (cached !== undefined && original !== undefined) {
					try {
						const body = await readFile(cached);
						return {
							source: cached,
							bytes: body.byteLength,
							resized: true,
							cacheHit: true,
						};
					} catch {
						// Missing/unreadable derivatives fall through to the source.
					}
					try {
						await readFile(original);
						return {
							source,
							bytes: input.byteLength,
							resized: false,
							cacheHit: true,
						};
					} catch {
						// A small source needs only a marker, never a duplicate image.
					}
				}
				const metadata = await sharp(input).metadata();
				const resized = metadata.width === undefined || metadata.width > width;
				const body = resized
					? await sharp(input)
							.resize({
								width,
								withoutEnlargement: true,
							})
							.avif({
								lossless: true,
								chromaSubsampling: "4:4:4",
								effort: 1,
							})
							.toBuffer()
					: input;
				let output: string | Buffer = resized ? body : source;
				if (cache !== undefined && cached !== undefined && original !== undefined) {
					try {
						await mkdir(cache.directory, {
							recursive: true,
						});
						await writeFile(resized ? cached : original, resized ? body : "");
						if (resized) output = cached;
					} catch {
						// A read-only/full cache cannot fail an otherwise valid build.
					}
				}
				return {
					source: output,
					bytes: body.byteLength,
					resized,
					cacheHit: false,
				};
			},
			catch: (cause) => cause,
		}),
);

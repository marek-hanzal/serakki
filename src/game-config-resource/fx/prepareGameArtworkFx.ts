import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";

import { withNodeImageProcessingFx } from "~/image-processing/fx/withNodeImageProcessingFx";
import { ImageProcessing } from "~/image-processing/service/ImageProcessing";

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
export const prepareGameArtworkFx = Effect.fn("prepareGameArtworkFx")(function* ({
	source,
	width,
	cache,
}: prepareGameArtworkFx.Props) {
	const input = yield* Effect.tryPromise({
		try: () => readFile(source),
		catch: (cause) => cause,
	});
	const key = createHash("sha256").update(input).digest("hex");
	const cached = cache === undefined ? undefined : join(cache.directory, `${key}.avif`);
	const original = cache === undefined ? undefined : join(cache.directory, `${key}.original`);
	if (cached !== undefined && original !== undefined) {
		const body = yield* Effect.tryPromise(() => readFile(cached)).pipe(
			Effect.catch(() => Effect.succeed(undefined)),
		);
		if (body !== undefined)
			return {
				source: cached,
				bytes: body.byteLength,
				resized: true,
				cacheHit: true,
			} satisfies prepareGameArtworkFx.Output;
		const marker = yield* Effect.tryPromise(() => readFile(original)).pipe(
			Effect.catch(() => Effect.succeed(undefined)),
		);
		if (marker !== undefined)
			return {
				source,
				bytes: input.byteLength,
				resized: false,
				cacheHit: true,
			} satisfies prepareGameArtworkFx.Output;
	}
	const processing = yield* ImageProcessing;
	const pixels = yield* processing.processFx({
		bytes: input,
		format: "avif",
		output: "rgba",
	});
	const resized = pixels.width > width;
	const body = resized
		? Buffer.from(
				(yield* processing.processFx({
					bytes: pixels.bytes,
					format: "rgba",
					inputWidth: pixels.width,
					inputHeight: pixels.height,
					output: "avif",
					width,
					fit: "inside",
				})).bytes,
			)
		: input;
	let output: string | Buffer = resized ? body : source;
	if (cache !== undefined && cached !== undefined && original !== undefined) {
		const written = yield* Effect.tryPromise(async () => {
			await mkdir(cache.directory, {
				recursive: true,
			});
			await writeFile(resized ? cached : original, resized ? body : "");
			return true;
		}).pipe(Effect.catch(() => Effect.succeed(false)));
		// A read-only/full cache cannot fail an otherwise valid build.
		if (written && resized) output = cached;
	}
	return {
		source: output,
		bytes: body.byteLength,
		resized,
		cacheHit: false,
	} satisfies prepareGameArtworkFx.Output;
}, withNodeImageProcessingFx);

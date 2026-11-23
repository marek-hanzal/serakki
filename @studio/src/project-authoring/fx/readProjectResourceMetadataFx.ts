import type { z } from "zod";
import { Effect, FileSystem, Option } from "effect";

import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { readResourceFileVersionFn } from "~studio/resource-delivery/fn/readResourceFileVersionFn";

/** Reads resource presentation and cache identity without opening or decoding media bodies. */
export const readProjectResourceMetadataFx = Effect.fn("readProjectResourceMetadataFx")(function* (
	resourceUid: number,
	type: ResourceTypeSchema.Type,
	target: string,
	title: string,
) {
	const fileSystem = yield* FileSystem.FileSystem;
	const stat = yield* fileSystem.stat(target);
	if (stat.type !== "File")
		return yield* Effect.fail(new Error(`Studio resource ${target} is not a file.`));
	const size = Number(stat.size);
	return {
		uid: resourceUid,
		type,
		title,
		size,
		version: readResourceFileVersionFn({
			size,
			mtimeMs: Option.getOrUndefined(stat.mtime)?.getTime() ?? 0,
			birthtimeMs: Option.getOrUndefined(stat.birthtime)?.getTime() ?? 0,
			dev: stat.dev,
			ino: Option.getOrUndefined(stat.ino) ?? 0n,
		}),
	} satisfies z.infer<typeof ResourceProjectionSchema>;
});

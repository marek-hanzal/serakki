import { stat } from "node:fs/promises";
import { Effect, FileSystem, Path } from "effect";
import { match } from "ts-pattern";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { writeCachedVisualResourceFx } from "~/game-config-resource/fx/writeCachedVisualResourceFx";
import { normalizeVisualResourceFileFx } from "~/game-config-resource/fx/normalizeVisualResourceFileFx";
import { validateOggOpusFileFx } from "~/game-config-resource/fx/validateOggOpusFileFx";

export namespace stageSerapackResourcesFx {
	export interface Props {
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<ResourceDescriptorSchema.Type>;
		readonly targetDirectory: string;
		readonly skipValidation?: boolean;
		readonly visualCache?: writeCachedVisualResourceFx.Cache;
	}

	export interface File {
		readonly uid: string;
		readonly type: ResourceTypeSchema.Type;
		readonly path: string;
		readonly length: number;
	}
}

const readStagedLengthFx = Effect.fn("stageSerapackResourcesFx.readStagedLengthFx")(
	(path: string) =>
		Effect.tryPromise({
			try: async () => Number((await stat(path)).size),
			catch: (cause) => cause,
		}),
);

/** Owns the same selected, staged resource bytes for validation and packing. */
export const stageSerapackResourcesFx = Effect.fn("stageSerapackResourcesFx")(function* ({
	config,
	resources,
	targetDirectory,
	skipValidation = false,
	visualCache,
}: stageSerapackResourcesFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	yield* fileSystem.makeDirectory(targetDirectory);
	const musicUids = new Set(
		readGameResourceUsagesFn(prepareGameConfigFn(config))
			.filter((usage) => usage.resourceType === "music")
			.map((usage) => usage.resourceUid),
	);
	const selected = resources.filter(
		(resource) => resource.type !== "music" || musicUids.has(resource.uid),
	);
	let cacheHits = 0;
	let cacheMisses = 0;
	const staged: stageSerapackResourcesFx.File[] = [];
	for (let index = 0; index < selected.length; index += 1) {
		const resource = selected[index];
		const target = path.join(targetDirectory, String(index).padStart(6, "0"));
		const visual = resource.type === "artwork" || resource.type === "image";
		const stagedSource = visual ? `${target}.source` : target;
		yield* fileSystem.copyFile(resource.path, stagedSource);
		const length = yield* match(resource.type)
			.with("artwork", "image", (type) =>
				normalizeVisualResourceFileFx(
					stagedSource,
					target,
					resource.uid,
					type,
					visualCache,
				).pipe(
					Effect.map((result) => {
						if (result.cacheHit) cacheHits += 1;
						else cacheMisses += 1;
						return result.bytes;
					}),
				),
			)
			.with("music", "sfx", () =>
				skipValidation
					? readStagedLengthFx(target)
					: validateOggOpusFileFx(target, resource.uid),
			)
			.exhaustive();
		if (visual) yield* fileSystem.remove(stagedSource);
		staged.push({
			uid: resource.uid,
			type: resource.type,
			path: target,
			length,
		});
	}
	if (visualCache !== undefined)
		yield* Effect.log(`Packed visual cache: ${cacheHits} hits, ${cacheMisses} conversions.`);
	return staged;
});

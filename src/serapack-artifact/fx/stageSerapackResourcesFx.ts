import { stat } from "node:fs/promises";
import { Effect, FileSystem, Path } from "effect";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { writeCachedVisualResourceFx } from "~/game-config-resource/fx/writeCachedVisualResourceFx";
import { resizeVisualResourceFileFx } from "~/game-config-resource/fx/resizeVisualResourceFileFx";
import { ArtworkLimits } from "~/game-config-resource/constant/ArtworkLimits";

export namespace stageSerapackResourcesFx {
	export interface Props {
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<ResourceDescriptorSchema.Type>;
		readonly targetDirectory: string;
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

/** Selects delivery resources; imported media is trusted and only oversized Artwork is resized. */
export const stageSerapackResourcesFx = Effect.fn("stageSerapackResourcesFx")(function* ({
	config,
	resources,
	targetDirectory,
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
		const artwork = resource.type === "artwork";
		const stagedSource = artwork ? `${target}.source` : target;
		yield* fileSystem.copyFile(resource.path, stagedSource);
		let length;
		if (artwork) {
			const result = yield* resizeVisualResourceFileFx({
				source: stagedSource,
				target,
				width: ArtworkLimits.packedMaxDimension,
				cache: visualCache,
			});
			length = result.bytes;
			if (!result.copied) {
				if (result.cacheHit) cacheHits += 1;
				else cacheMisses += 1;
			}
			yield* fileSystem.remove(stagedSource);
		} else length = yield* readStagedLengthFx(target);
		staged.push({
			uid: resource.uid,
			type: resource.type,
			path: target,
			length,
		});
	}
	if (visualCache !== undefined)
		yield* Effect.log(
			`Packed Artwork resize cache: ${cacheHits} hits, ${cacheMisses} conversions.`,
		);
	return staged;
});

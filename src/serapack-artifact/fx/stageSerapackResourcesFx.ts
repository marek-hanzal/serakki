import { stat } from "node:fs/promises";
import { Effect, FileSystem, Path } from "effect";
import { match } from "ts-pattern";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { normalizeArtworkPngFileFx } from "~/game-config-resource/fx/normalizeArtworkPngFileFx";
import { validateOggOpusFileFx } from "~/game-config-resource/fx/validateOggOpusFileFx";
import { validatePngResourceFileFx } from "~/game-config-resource/fx/validatePngResourceFileFx";

export namespace stageSerapackResourcesFx {
	export interface Props {
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<ResourceDescriptorSchema.Type>;
		readonly targetDirectory: string;
		readonly skipValidation?: boolean;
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
	const staged: stageSerapackResourcesFx.File[] = [];
	for (let index = 0; index < selected.length; index += 1) {
		const resource = selected[index];
		const target = path.join(targetDirectory, String(index).padStart(6, "0"));
		if (resource.type !== "artwork") yield* fileSystem.copyFile(resource.path, target);
		const length = yield* match(resource.type)
			.with("artwork", () => normalizeArtworkPngFileFx(resource.path, target, resource.uid))
			.with("image", () =>
				skipValidation
					? readStagedLengthFx(target)
					: validatePngResourceFileFx(target, resource.uid),
			)
			.with("music", "sfx", () =>
				skipValidation
					? readStagedLengthFx(target)
					: validateOggOpusFileFx(target, resource.uid),
			)
			.exhaustive();
		staged.push({
			uid: resource.uid,
			type: resource.type,
			path: target,
			length,
		});
	}
	return staged;
});

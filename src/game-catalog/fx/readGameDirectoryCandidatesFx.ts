import { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";
import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { admitGameRuntimeFx } from "~/game-directory/fx/admitGameRuntimeFx";
import { GameRuntimeIncompatibleError } from "~/game-directory/error/GameRuntimeIncompatibleError";
import { compareGameDirectorySourcesFn } from "~/game-catalog/fn/compareGameDirectorySourcesFn";
import { Effect } from "effect";

import { SerakkiVersionIncompatibleError } from "~/application-version/error/SerakkiVersionIncompatibleError";
import { readGameDirectoryDescriptorFn } from "~/game-catalog/fn/readGameDirectoryDescriptorFn";
import type { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

export interface LoadedGameDirectoryResource {
	readonly uid: string;
	readonly type: ResourceTypeSchema.Type;
	readonly url: string;
}

export interface LoadedGameDirectory {
	readonly descriptor: GameDirectoryDescriptor;
	readonly payload: {
		readonly version: GameVersionSchema.Type;
		readonly serakki: SerakkiVersionSchema.Type;
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<LoadedGameDirectoryResource>;
		readonly resourceAccess?: BunnyDirectoryAccessSchema.Type;
	};
}

/** Selects the first valid user-first installed candidate. */
export const readGameDirectoryCandidatesFx = Effect.fn("readGameDirectoryCandidatesFx")(function* (
	files: ReadonlyArray<GameDirectoryStorage.InstalledFile>,
	runtime: GameRuntimeEnumSchema.Type,
) {
	const candidates = [
		...files,
	].sort((left, right) => compareGameDirectorySourcesFn(left.source, right.source));
	let incompatibility: SerakkiVersionIncompatibleError | GameRuntimeIncompatibleError | undefined;
	for (const file of candidates) {
		const result = yield* Effect.result(
			Effect.try({
				try: (): LoadedGameDirectory => {
					const config = GameConfigSchema.parse(file.config);
					if (config.meta.id !== file.packageId)
						throw new Error(
							`GameDirectory was addressed as package ${file.packageId}, but its config declares ${config.meta.id}.`,
						);
					const descriptor = readGameDirectoryDescriptorFn(file);
					if (descriptor === undefined)
						throw new Error("Invalid game descriptor versions.");
					return {
						descriptor,
						payload: {
							version: descriptor.version,
							serakki: descriptor.serakki,
							config,
							resources: file.resources,
							resourceAccess:
								file.resourceAccess === undefined
									? undefined
									: BunnyDirectoryAccessSchema.parse(file.resourceAccess),
						},
					};
				},
				catch: (cause) => cause,
			}).pipe(
				Effect.tap((loaded) =>
					admitGameRuntimeFx(runtime, loaded.payload.config.meta.runtime),
				),
			),
		);
		if (result._tag === "Success") return result.success;
		if (
			result.failure instanceof SerakkiVersionIncompatibleError ||
			result.failure instanceof GameRuntimeIncompatibleError
		)
			incompatibility ??= result.failure;
	}
	if (incompatibility !== undefined) return yield* Effect.fail(incompatibility);
	return undefined;
});

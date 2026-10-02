import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { admitSerapackRuntimeFx } from "~/serapack-admission/fx/admitSerapackRuntimeFx";
import { SerapackRuntimeIncompatibleError } from "~/serapack-admission/error/SerapackRuntimeIncompatibleError";
import { compareSerapackSourcesFn } from "~/serapack-catalog/fn/compareSerapackSourcesFn";
import { Effect } from "effect";

import { SerakkiVersionIncompatibleError } from "~/application-version/error/SerakkiVersionIncompatibleError";
import { readSerapackDescriptorFn } from "~/serapack-catalog/fn/readSerapackDescriptorFn";
import type { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import type { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import type { SerapackDescriptor } from "~/serapack-catalog/type/SerapackDescriptor";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

export interface LoadedSerapackResource {
	readonly uid: string;
	readonly type: ResourceTypeSchema.Type;
	readonly url: string;
}

export interface LoadedSerapack {
	readonly descriptor: SerapackDescriptor;
	readonly payload: {
		readonly version: GameVersionSchema.Type;
		readonly serakki: SerakkiVersionSchema.Type;
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<LoadedSerapackResource>;
	};
}

/** Selects the first valid user-first installed candidate. */
export const readSerapackCandidatesFx = Effect.fn("readSerapackCandidatesFx")(function* (
	files: ReadonlyArray<SerapackStorage.LoadedFile>,
	runtime: GameRuntimeEnumSchema.Type,
) {
	const candidates = [
		...files,
	].sort((left, right) => compareSerapackSourcesFn(left.source, right.source));
	let incompatibility:
		| SerakkiVersionIncompatibleError
		| SerapackRuntimeIncompatibleError
		| undefined;
	for (const file of candidates) {
		const result = yield* Effect.result(
			Effect.try({
				try: (): LoadedSerapack => {
					const config = GameConfigSchema.parse(file.config);
					if (config.meta.id !== file.packageId)
						throw new Error(
							`Serapack was addressed as package ${file.packageId}, but its config declares ${config.meta.id}.`,
						);
					const descriptor = readSerapackDescriptorFn(file);
					if (descriptor === undefined)
						throw new Error("Invalid Serapack descriptor versions.");
					return {
						descriptor,
						payload: {
							version: descriptor.version,
							serakki: descriptor.serakki,
							config,
							resources: file.resources,
						},
					};
				},
				catch: (cause) => cause,
			}).pipe(
				Effect.tap((loaded) =>
					admitSerapackRuntimeFx(runtime, loaded.payload.config.meta.runtime),
				),
			),
		);
		if (result._tag === "Success") return result.success;
		if (
			result.failure instanceof SerakkiVersionIncompatibleError ||
			result.failure instanceof SerapackRuntimeIncompatibleError
		)
			incompatibility ??= result.failure;
	}
	if (incompatibility !== undefined) return yield* Effect.fail(incompatibility);
	return undefined;
});

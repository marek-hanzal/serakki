import { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";
import { compareGameDirectorySourcesFn } from "~/game-catalog/fn/compareGameDirectorySourcesFn";
import { Effect } from "effect";
import { SerakkiVersionIncompatibleError } from "~/application-version/error/SerakkiVersionIncompatibleError";
import { readGameDirectoryDescriptorFn } from "~/game-catalog/fn/readGameDirectoryDescriptorFn";
import { type GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { type LoadedGameDirectory } from "~/game-catalog/type/LoadedGameDirectory";
/** Selects the first valid user-first installed candidate. */
export const readGameDirectoryCandidatesFx = Effect.fn("readGameDirectoryCandidatesFx")(function* (
	files: ReadonlyArray<GameDirectoryStorage.InstalledFile>,
) {
	const candidates = [
		...files,
	].sort((left, right) => compareGameDirectorySourcesFn(left.source, right.source));
	let incompatibility: SerakkiVersionIncompatibleError | undefined;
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
			}),
		);
		if (result._tag === "Success") return result.success;
		if (result.failure instanceof SerakkiVersionIncompatibleError)
			incompatibility ??= result.failure;
	}
	if (incompatibility !== undefined) return yield* Effect.fail(incompatibility);
	return undefined;
});

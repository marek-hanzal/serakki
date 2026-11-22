import { Effect, Scope } from "effect";

import { recoverExactCauseFailureFx } from "~/effect-cause/fx/recoverExactCauseFailureFx";
import { readGameDirectoryDescriptorFn } from "~/game-catalog/fn/readGameDirectoryDescriptorFn";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { type LoadedGameDirectory } from "~/game-catalog/type/LoadedGameDirectory";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export namespace loadGameDirectoryFx {
	export interface Props {
		packageId: string;
	}
}

/** Loads and revalidates the host-selected package directory before game bootstrap. */
export const loadGameDirectoryFx = Effect.fn("loadGameDirectoryFx")(function* ({
	packageId,
}: loadGameDirectoryFx.Props) {
	const storage = yield* GameDirectoryStorage;
	const scope = yield* Effect.scope;
	const file = yield* Effect.uninterruptible(
		Effect.gen(function* () {
			const file = yield* storage.readFx(packageId);
			if (file === null) return file;
			// The consumer keeps only the grant ID, independent of this read's trace and payload.
			const sessionId = file.resourceSessionId;
			yield* Scope.addFinalizer(
				scope,
				Effect.suspend(() =>
					storage.releaseResourcesFx([
						sessionId,
					]),
				).pipe(
					Effect.catchCause((cause) => {
						return recoverExactCauseFailureFx(cause, () =>
							Effect.logWarning("Game resource session release failed.", cause),
						);
					}),
				),
			);
			return file;
		}),
	);
	if (file === null) return yield* Effect.fail(new Error(`Game ${packageId} is not registered.`));
	return yield* Effect.try({
		try: (): LoadedGameDirectory => {
			const config = GameConfigSchema.parse(file.config);
			if (config.meta.id !== file.packageId)
				throw new Error(
					`GameDirectory was addressed as package ${file.packageId}, but its config declares ${config.meta.id}.`,
				);
			const descriptor = readGameDirectoryDescriptorFn(file);
			if (descriptor === undefined) throw new Error("Invalid game descriptor versions.");
			return {
				descriptor,
				payload: {
					version: descriptor.version,
					config,
					resources: file.resources,
				},
			};
		},
		catch: (cause) => cause,
	});
});

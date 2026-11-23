import { Effect, Scope } from "effect";

import { recoverExactCauseFailureFx } from "~/effect-cause/fx/recoverExactCauseFailureFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { type LoadedGameDirectory } from "~/game-catalog/type/LoadedGameDirectory";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export namespace loadGameDirectoryFx {
	export interface Props {
		packageId: string;
	}
}

/** Loads and revalidates the requested package directory before game bootstrap. */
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
			// A host answer for another package is an ordinary rejected load, before any Game exists.
			if (file.packageId !== packageId)
				throw new Error(
					`GameDirectory was requested as package ${packageId}, but the host returned ${file.packageId}.`,
				);
			const config = GameConfigSchema.parse(file.config);
			if (config.meta.id !== file.packageId)
				throw new Error(
					`GameDirectory was addressed as package ${file.packageId}, but its config declares ${config.meta.id}.`,
				);
			// The descriptor outlives this read; it never retains the grant or the raw payload.
			const { resourceSessionId: _, config: __, resources, ...descriptor } = file;
			return {
				descriptor,
				payload: {
					version: descriptor.version,
					config,
					resources,
				},
			};
		},
		catch: (cause) => cause,
	});
});

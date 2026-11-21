import { Effect, Scope } from "effect";

import { recoverExactCauseFailureFx } from "~/application-diagnostics/fx/recoverExactCauseFailureFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { readGameDirectoryCandidatesFx } from "~/game-catalog/fx/readGameDirectoryCandidatesFx";

export namespace loadGameDirectoryFx {
	export interface Props {
		packageId: string;
	}
}

/** Loads and revalidates a bundled or persisted package binary before game bootstrap. */
export const loadGameDirectoryFx = Effect.fn("loadGameDirectoryFx")(function* ({
	packageId,
}: loadGameDirectoryFx.Props) {
	const storage = yield* GameDirectoryStorage;
	const scope = yield* Effect.scope;
	const candidates = yield* Effect.uninterruptible(
		Effect.gen(function* () {
			const files = yield* storage.readFx(packageId);
			if (files.length === 0) return files;
			// The consumer keeps only the grant IDs, independent of this read's trace and payload.
			const sessionIds = files.map(({ resourceSessionId }) => resourceSessionId);
			yield* Scope.addFinalizer(
				scope,
				Effect.suspend(() => storage.releaseResourcesFx(sessionIds)).pipe(
					Effect.catchCause((cause) => {
						return recoverExactCauseFailureFx(cause, () =>
							Effect.logWarning("Game resource session release failed.", cause),
						);
					}),
				),
			);
			return files;
		}),
	);
	const loaded = yield* readGameDirectoryCandidatesFx(candidates);
	if (loaded === undefined) {
		return yield* Effect.fail(new Error(`Game ${packageId} is not registered.`));
	}
	return loaded;
});

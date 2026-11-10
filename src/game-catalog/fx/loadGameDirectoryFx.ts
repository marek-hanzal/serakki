import { Cause, Effect, Option, Result, Scope } from "effect";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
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
						if (Option.isSome(readExactCauseFailureFn(cause)))
							return Effect.logWarning(
								"Game resource session release failed.",
								cause,
							);
						const error = Cause.findError(cause);
						// Finalizers cannot fail typed; keep mixed reasons together as one cleanup defect.
						return Result.isFailure(error)
							? Effect.failCause(error.failure)
							: Effect.die(cause);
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

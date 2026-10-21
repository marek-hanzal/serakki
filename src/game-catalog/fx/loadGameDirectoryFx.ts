import { Cause, Effect, Option, Result } from "effect";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { readGameDirectoryCandidatesFx } from "~/game-catalog/fx/readGameDirectoryCandidatesFx";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";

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
	return yield* Effect.gen(function* () {
		const candidates = yield* Effect.acquireRelease(storage.readFx(packageId), (files) => {
			const sessionIds = files.flatMap((file) =>
				file.resourceSessionId === undefined
					? []
					: [
							file.resourceSessionId,
						],
			);
			if (sessionIds.length === 0 || storage.releaseResourcesFx === undefined)
				return Effect.void;
			return storage.releaseResourcesFx(sessionIds).pipe(
				Effect.catchCause((cause) => {
					if (Option.isSome(readExactCauseFailureFn(cause)))
						return Effect.logWarning("Game resource session release failed.", cause);
					const error = Cause.findError(cause);
					// Finalizers cannot fail typed; keep mixed reasons together as one cleanup defect.
					return Result.isFailure(error)
						? Effect.failCause(error.failure)
						: Effect.die(cause);
				}),
			);
		});
		const loaded = yield* readGameDirectoryCandidatesFx(candidates, SerakkiBuild.mode);
		if (loaded === undefined) {
			return yield* Effect.fail(new Error(`Game ${packageId} is not registered.`));
		}
		return loaded;
	});
});

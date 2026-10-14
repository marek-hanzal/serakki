import { Effect } from "effect";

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
			return storage
				.releaseResourcesFx(sessionIds)
				.pipe(
					Effect.catchCause((cause) =>
						Effect.logWarning("Game resource session release failed.", cause),
					),
				);
		});
		const loaded = yield* readGameDirectoryCandidatesFx(candidates, SerakkiBuild.SERAKKI_MODE);
		if (loaded === undefined) {
			return yield* Effect.fail(new Error(`Game ${packageId} is not registered.`));
		}
		return loaded;
	});
});

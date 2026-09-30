import { Effect } from "effect";

import type { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import { createElectronSerapackStorageFx } from "~/serapack-catalog/fx/createElectronSerapackStorageFx";
import { readSerapackCandidatesFx } from "~/serapack-catalog/fx/readSerapackCandidatesFx";

export namespace loadSerapackFx {
	export interface Props {
		packageId: string;
		storage?: SerapackStorage;
	}
}

/** Loads and revalidates a bundled or persisted package binary before game bootstrap. */
export const loadSerapackFx = Effect.fn("loadSerapackFx")(function* ({
	packageId,
	storage: providedStorage,
}: loadSerapackFx.Props) {
	const storage = providedStorage ?? (yield* createElectronSerapackStorageFx());
	return yield* Effect.gen(function* () {
		const candidates = yield* Effect.acquireRelease(storage.readFx(packageId), (files) => {
			const leaseIds = files.flatMap((file) =>
				file.installationLeaseId === undefined
					? []
					: [
							file.installationLeaseId,
						],
			);
			if (leaseIds.length === 0 || storage.releaseInstallationsFx === undefined)
				return Effect.void;
			return storage
				.releaseInstallationsFx(leaseIds)
				.pipe(
					Effect.catchCause((cause) =>
						Effect.logWarning(
							"Installation lease release failed; native storage remains pinned.",
							cause,
						),
					),
				);
		});
		const loaded = yield* readSerapackCandidatesFx(candidates);
		if (loaded === undefined) {
			return yield* Effect.fail(new Error(`Serapack ${packageId} is not installed.`));
		}
		return loaded;
	});
});

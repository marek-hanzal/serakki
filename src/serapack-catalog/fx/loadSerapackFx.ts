import { Effect } from "effect";

import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import { readSerapackCandidatesFx } from "~/serapack-catalog/fx/readSerapackCandidatesFx";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";

export namespace loadSerapackFx {
	export interface Props {
		packageId: string;
	}
}

/** Loads and revalidates a bundled or persisted package binary before game bootstrap. */
export const loadSerapackFx = Effect.fn("loadSerapackFx")(function* ({
	packageId,
}: loadSerapackFx.Props) {
	const storage = yield* SerapackStorage;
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
		const loaded = yield* readSerapackCandidatesFx(candidates, SerakkiBuild.SERAKKI_MODE);
		if (loaded === undefined) {
			return yield* Effect.fail(new Error(`Serapack ${packageId} is not installed.`));
		}
		return loaded;
	});
});

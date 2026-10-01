import { Effect } from "effect";

import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import { readSerapackCandidatesFx } from "~/serapack-catalog/fx/readSerapackCandidatesFx";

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
		const candidates = yield* storage.readFx(packageId);
		const loaded = yield* readSerapackCandidatesFx(candidates);
		if (loaded === undefined) {
			return yield* Effect.fail(new Error(`Serapack ${packageId} is not installed.`));
		}
		return loaded;
	});
});

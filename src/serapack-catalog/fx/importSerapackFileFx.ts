import { Effect } from "effect";

import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";

/** Lets main select, stream-validate, and persist one local Serapack. */
export const importSerapackFileFx = Effect.fn("importSerapackFileFx")(function* () {
	const storage = yield* SerapackStorage;
	if (storage.importFx === undefined)
		return yield* Effect.fail(new Error("Serapack file import is unavailable."));
	const imported = yield* storage.importFx;
	return imported === null
		? null
		: {
				packageId: imported.packageId,
				contentHash: imported.contentHash,
				title: imported.title,
				runtime: imported.runtime,
				iconUrl: imported.iconUrl,
				version: imported.version,
				serakki: imported.serakki,
				projectRevision: imported.projectRevision,
				provenance: imported.provenance,
				source: imported.source,
				overridesBundled: imported.overridesBundled,
				isDefault: imported.isDefault,
				filename: imported.filename,
			};
});

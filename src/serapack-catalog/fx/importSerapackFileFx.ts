import { Effect } from "effect";

import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";

/** Lets main stream-validate and persist the selected local Serapack. */
export const importSerapackFileFx = Effect.fn("importSerapackFileFx")(function* (
	sourcePath: string,
) {
	const storage = yield* SerapackStorage;
	if (storage.importFx === undefined)
		return yield* Effect.fail(new Error("Serapack file import is unavailable."));
	const imported = yield* storage.importFx(sourcePath);
	return {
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

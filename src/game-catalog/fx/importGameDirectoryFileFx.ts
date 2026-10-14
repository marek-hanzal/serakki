import { Effect } from "effect";

import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";

/** Lets main stream-validate and persist the selected local GameDirectory. */
export const importGameDirectoryFileFx = Effect.fn("importGameDirectoryFileFx")(function* (
	sourcePath: string,
) {
	const storage = yield* GameDirectoryStorage;
	if (storage.importFx === undefined)
		return yield* Effect.fail(new Error("GameDirectory file import is unavailable."));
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
		source: imported.source,
		overridesBundled: imported.overridesBundled,
		isDefault: imported.isDefault,
		filename: imported.filename,
	};
});

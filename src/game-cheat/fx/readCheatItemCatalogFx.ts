import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { ArtworkMaterialNotFoundError } from "~/artwork-material/error/ArtworkMaterialNotFoundError";

interface CheatItemCatalogEntry {
	readonly itemUid: IdSchema.Type;
	readonly sourceResourceUid: IdSchema.Type;
	readonly title: string;
}

/** Reads the immutable Board-spawnable item catalog for Cheat Spotlight. */
export const readCheatItemCatalogFx = Effect.fn("readCheatItemCatalogFx")(function* () {
	const config = yield* GameConfigFx;
	const entries: CheatItemCatalogEntry[] = [];
	for (const item of config.itemById.values()) {
		const material = readArtworkMaterialFn({
			materials: config.materials,
			uid: item.artwork.materialUid,
		});
		if (material === undefined)
			return yield* Effect.fail(
				new ArtworkMaterialNotFoundError({
					materialUid: item.artwork.materialUid,
				}),
			);
		entries.push({
			itemUid: item.uid,
			sourceResourceUid: material.artworkUid,
			title: item.title,
		});
	}
	return entries.sort(
		(first, second) =>
			first.title.localeCompare(second.title) || first.itemUid.localeCompare(second.itemUid),
	);
});

import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { ArtworkMaterialNotFoundError } from "~/artwork-material/error/ArtworkMaterialNotFoundError";

interface CheatItemCatalogEntry {
	readonly itemUid: IdSchema.Type;
	readonly sourceResourceUids: readonly [
		IdSchema.Type,
		IdSchema.Type?,
	];
	readonly title: string;
}

/** Reads the immutable Board-spawnable item catalog for Cheat Spotlight. */
export const readCheatItemCatalogFx = Effect.fn("readCheatItemCatalogFx")(function* () {
	const config = yield* GameConfigFx;
	const entries: CheatItemCatalogEntry[] = [];
	for (const item of config.itemById.values()) {
		const [baseUid, overlayUid] = item.artwork.default;
		const base = readArtworkMaterialFn({
			materials: config.materials,
			uid: baseUid,
		});
		if (base === undefined)
			return yield* Effect.fail(
				new ArtworkMaterialNotFoundError({
					materialUid: baseUid,
				}),
			);
		const overlay =
			overlayUid === undefined
				? undefined
				: readArtworkMaterialFn({
						materials: config.materials,
						uid: overlayUid,
					});
		if (overlayUid !== undefined && overlay === undefined)
			return yield* Effect.fail(
				new ArtworkMaterialNotFoundError({
					materialUid: overlayUid,
				}),
			);
		entries.push({
			itemUid: item.uid,
			sourceResourceUids:
				overlay === undefined
					? [
							base.artworkUid,
						]
					: [
							base.artworkUid,
							overlay.artworkUid,
						],
			title: item.title,
		});
	}
	return entries.sort(
		(first, second) =>
			first.title.localeCompare(second.title) || first.itemUid.localeCompare(second.itemUid),
	);
});

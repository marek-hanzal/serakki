import { Effect } from "effect";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { ArtworkMaterialNotFoundError } from "~/artwork-material/error/ArtworkMaterialNotFoundError";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";

/** Projects the immutable face of one canonical item for retained renderer motion. */
export const readTileActorVisualFx = Effect.fnUntraced(function* ({
	game,
	item,
}: {
	readonly game: Pick<GameEngine, "config" | "getResourceUrlFn">;
	readonly item: ItemSchema.Type;
}) {
	const sourceIds = item.artwork.default;
	const resolveFx = Effect.fnUntraced(function* (materialUid: string) {
		const definition = readArtworkMaterialFn({
			materials: game.config.materials,
			uid: materialUid,
		});
		if (definition === undefined)
			return yield* Effect.fail(
				new ArtworkMaterialNotFoundError({
					materialUid,
				}),
			);
		const sourceFn = (uid: string | undefined) =>
			uid === undefined ? undefined : game.getResourceUrlFn(uid);
		return {
			definition,
			albedo: game.getResourceUrlFn(definition.artworkUid),
			normal: sourceFn(definition.normal?.artworkUid),
			roughness: sourceFn(definition.roughness?.artworkUid),
			metallic: sourceFn(definition.metallic?.artworkUid),
			specular: sourceFn(definition.specular?.artworkUid),
			emissive: sourceFn(definition.emissive?.artworkUid),
			glow: sourceFn(definition.glow?.artworkUid),
		} satisfies ArtworkMaterial;
	});
	return {
		itemUid: item.uid,
		...(item.lighting === undefined
			? {}
			: {
					lighting: item.lighting,
				}),
		artworkScale: item.artwork.scale,
		material: yield* resolveFx(sourceIds[0]),
		...(sourceIds[1] === undefined
			? {}
			: {
					compositeMaterial: yield* resolveFx(sourceIds[1]),
				}),
	} satisfies TileActorVisual;
});

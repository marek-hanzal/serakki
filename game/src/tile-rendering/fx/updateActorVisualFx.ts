import { Effect } from "effect";
import { updateActorArtworkLayoutFx } from "~/tile-rendering/fx/updateActorArtworkLayoutFx";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";

export namespace updateActorVisualFx {
	export interface Props {
		readonly item: TileActorItem;
		readonly size: number;
		readonly visual: ActorVisual;
	}
}

/** Updates one retained face's authored geometry without replacing its texture leases. */
export const updateActorVisualFx = Effect.fnUntraced(function* ({
	item,
	size,
	visual,
}: updateActorVisualFx.Props) {
	visual.item = item;
	visual.size = size;
	const previousArtwork = visual.artworkLayout;
	const artwork = yield* updateActorArtworkLayoutFx(visual);
	const artworkChanged = previousArtwork !== artwork;
	return artworkChanged;
});

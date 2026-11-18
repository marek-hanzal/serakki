import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";
import { Effect } from "effect";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { transitionActorVisualFx } from "~/tile-rendering/fx/transitionActorVisualFx";
import { updateActorVisualFx } from "~/tile-rendering/fx/updateActorVisualFx";
import { updateActorProgressFx } from "~/tile-rendering/fx/updateActorProgressFx";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { isSameTileActorArtworkFn } from "~/tile-rendering/fn/isSameTileActorArtworkFn";

export namespace updateTileActorFx {
	export interface Props {
		readonly advancedMaterials?: boolean;
		readonly actor: TileActor;
		readonly crossfadeArtworkFx: transitionActorVisualFx.Props["crossfadeArtworkFx"];
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: ScenePalette;
		readonly size: number;
		readonly textures: TextureStore.Materials;
	}
}

const sameVisualFn = (left: TileActorItem, right: TileActorItem) =>
	left.artworkScale === right.artworkScale && isSameTileActorArtworkFn(left, right);

/** Reconciles metadata and geometry while texture-bearing revisions publish only when ready. */
export const updateTileActorFx = Effect.fnUntraced(function* ({
	advancedMaterials,
	actor,
	crossfadeArtworkFx,
	frames,
	item,
	palette,
	size,
	textures,
}: updateTileActorFx.Props) {
	const pendingMatches =
		actor.pendingVisual !== null && sameVisualFn(actor.pendingVisual.item, item);
	const currentMatches = sameVisualFn(actor.currentVisual.item, item);
	const texturesChanged = !isSameTileActorArtworkFn(actor.currentVisual.item, item);

	actor.item = item;
	let visualChanged = actor.size !== size;
	if (visualChanged) {
		actor.size = size;
		actor.lifecycleLayer.position.set(
			size * tileArtworkGroundAnchor,
			size * tileArtworkGroundAnchor,
			0,
		);
	}

	for (const visual of actor.visuals) {
		const changed = yield* updateActorVisualFx({
			item: visual.item,
			size,
			visual,
		});
		visualChanged ||= changed;
	}

	if (pendingMatches && actor.pendingVisual !== null) {
		const changed = yield* updateActorVisualFx({
			item,
			size,
			visual: actor.pendingVisual,
		});
		visualChanged ||= changed;
	} else {
		if (texturesChanged || actor.pendingVisual !== null) {
			yield* transitionActorVisualFx({
				advancedMaterials,
				actor,
				crossfadeArtworkFx,
				frames,
				item,
				size,
				textures,
			});
		} else if (!currentMatches) {
			const changed = yield* updateActorVisualFx({
				item,
				size,
				visual: actor.currentVisual,
			});
			visualChanged ||= changed;
		} else {
			actor.currentVisual.item = item;
		}
	}
	if (visualChanged) yield* frames.invalidateFx;
	// Production progress belongs to the actor and follows canonical state while artwork loads.
	yield* updateActorProgressFx({
		actor,
		frames,
		item,
		palette,
		size,
	});
});

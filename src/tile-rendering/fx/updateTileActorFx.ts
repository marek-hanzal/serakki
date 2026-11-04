import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";
import { Effect } from "effect";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { readActorCursorFn } from "~/tile-rendering/fn/readActorCursorFn";
import { transitionActorVisualFx } from "~/tile-rendering/fx/transitionActorVisualFx";
import { updateActorVisualFx } from "~/tile-rendering/fx/updateActorVisualFx";
import { updateActorProgressFx } from "~/tile-rendering/fx/updateActorProgressFx";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { isSameTileActorArtworkFn } from "~/tile-rendering/fn/isSameTileActorArtworkFn";

export namespace updateTileActorFx {
	export interface Props {
		readonly actor: TileActor;
		readonly crossfadeArtworkFx: (props: {
			readonly actor: TileActor;
			readonly onCompleteFn: () => void;
		}) => Effect.Effect<void>;
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: ScenePalette;
		readonly size: number;
		readonly textures: TextureStore;
	}
}

const sameVisualFn = (left: TileActorItem, right: TileActorItem) =>
	left.artworkScale === right.artworkScale &&
	left.badgeCount === right.badgeCount &&
	isSameTileActorArtworkFn(left, right);

/** Reconciles metadata and geometry while texture-bearing revisions publish only when ready. */
export const updateTileActorFx = Effect.fnUntraced(function* ({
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
	if (!actor.dragging) {
		const cursor = readActorCursorFn({
			phase: "idle",
			item,
		});
		if (actor.cursor !== cursor) actor.cursor = cursor;
	}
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
			palette,
			size,
			visual,
		});
		visualChanged ||= changed;
	}

	if (pendingMatches && actor.pendingVisual !== null) {
		const changed = yield* updateActorVisualFx({
			item,
			palette,
			size,
			visual: actor.pendingVisual,
		});
		visualChanged ||= changed;
	} else {
		if (texturesChanged || actor.pendingVisual !== null) {
			yield* transitionActorVisualFx({
				actor,
				crossfadeArtworkFx,
				frames,
				item,
				palette,
				size,
				textures,
			});
		} else if (!currentMatches) {
			const changed = yield* updateActorVisualFx({
				item,
				palette,
				size,
				visual: actor.currentVisual,
			});
			visualChanged ||= changed;
		} else {
			actor.currentVisual.item = item;
		}
	}
	if (visualChanged) yield* frames.invalidateFx;
	// Progress and Clock belong to the actor, so they follow canonical state even while artwork loads.
	yield* updateActorProgressFx({
		actor,
		frames,
		item,
		palette,
		size,
	});
});

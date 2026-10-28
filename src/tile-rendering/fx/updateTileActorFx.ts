import { Effect } from "effect";
import { updateActorShadowsFx } from "~/tile-rendering/fx/updateActorShadowsFx";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { readActorCursorFn } from "~/tile-rendering/fn/readActorCursorFn";
import { transitionActorVisualFx } from "~/tile-rendering/fx/transitionActorVisualFx";
import { updateActorVisualFx } from "~/tile-rendering/fx/updateActorVisualFx";
import { updateActorProgressFx } from "~/tile-rendering/fx/updateActorProgressFx";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { isSameTileActorArtworkFn } from "~/tile-rendering/fn/isSameTileActorArtworkFn";

export namespace updateTileActorFx {
	export interface Props {
		readonly actor: PixiTileActor;
		readonly animator: ActorAnimator;
		readonly crossfadeArtworkFx: (props: {
			readonly actor: PixiTileActor;
			readonly onCompleteFn: () => void;
		}) => Effect.Effect<void>;
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: PixiScenePalette;
		readonly size: number;
		readonly textures: TextureStore;
	}
}

const sameVisualRevisionFn = (left: TileActorItem, right: TileActorItem) =>
	left.revision === right.revision &&
	left.artworkScale === right.artworkScale &&
	left.badgeCount === right.badgeCount &&
	left.colorFraction === right.colorFraction &&
	left.location.scope === right.location.scope &&
	isSameTileActorArtworkFn(left, right);

/** Reconciles metadata and geometry while texture-bearing revisions publish only when ready. */
export const updateTileActorFx = Effect.fn("updateTileActorFx")(function* ({
	actor,
	animator,
	crossfadeArtworkFx,
	frames,
	item,
	palette,
	size,
	textures,
}: updateTileActorFx.Props) {
	const pendingMatches =
		actor.pendingVisual !== null && sameVisualRevisionFn(actor.pendingVisual.item, item);
	const currentMatches = sameVisualRevisionFn(actor.currentVisual.item, item);
	const texturesChanged = !isSameTileActorArtworkFn(actor.currentVisual.item, item);
	const colorChanged = actor.currentVisual.item.colorFraction !== item.colorFraction;

	actor.item = item;
	if (!actor.dragging) {
		const cursor = readActorCursorFn({
			phase: "idle",
			item,
		});
		if (actor.container.cursor !== cursor) actor.container.cursor = cursor;
	}
	let visualChanged = actor.size !== size || !actor.container.hitArea;
	if (visualChanged) {
		actor.size = size;
		actor.lifecycleLayer.position.set(size / 2, size / 2);
		actor.lifecycleLayer.pivot.set(size / 2, size / 2);
		actor.hoverLayer.position.set(size / 2, size / 2);
		actor.hoverLayer.pivot.set(size / 2, size / 2);
		actor.visualLayer.position.set(size / 2, size / 2);
		actor.visualLayer.pivot.set(size / 2, size / 2);
		actor.container.hitArea = {
			contains: (x: number, y: number) => x >= 0 && x <= size && y >= 0 && y <= size,
		};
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
	if (texturesChanged) yield* animator.cancelChannelFx(actor, "artwork-color");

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
	if (!texturesChanged && colorChanged) {
		yield* animator.animateFx({
			actor,
			channel: "artwork-color",
			durationMs: 300,
			toFraction: item.colorFraction ?? 1,
		});
		visualChanged = true;
	}
	yield* updateActorShadowsFx(actor, actor.shadowLift);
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

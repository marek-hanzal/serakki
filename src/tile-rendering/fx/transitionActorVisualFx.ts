import { Effect } from "effect";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { whenVisualReadyFx } from "~/tile-rendering/fx/whenVisualReadyFx";
import { createActorVisualFx } from "~/tile-rendering/fx/createActorVisualFx";
import { destroyActorVisualFx } from "~/tile-rendering/fx/destroyActorVisualFx";
import { updateActorVisualFx } from "~/tile-rendering/fx/updateActorVisualFx";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { isSameTileActorArtworkFn } from "~/tile-rendering/fn/isSameTileActorArtworkFn";

export namespace transitionActorVisualFx {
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

/** Keeps the old face visible until the complete replacement is ready to publish. */
export const transitionActorVisualFx = Effect.fn("transitionActorVisualFx")(function* ({
	actor,
	crossfadeArtworkFx,
	frames,
	item,
	palette,
	size,
	textures,
}: transitionActorVisualFx.Props) {
	const context = yield* Effect.context();
	const runSyncFn = Effect.runSyncWith(context);
	const generation = ++actor.visualTransitionGeneration;

	const superseded = actor.pendingVisual;
	if (isSameTileActorArtworkFn(actor.currentVisual.item, item)) {
		actor.pendingVisual = null;
		if (superseded !== null) {
			actor.visuals.delete(superseded);
			yield* destroyActorVisualFx(superseded);
		}
		yield* updateActorVisualFx({
			item,
			palette,
			size,
			visual: actor.currentVisual,
		});
		yield* frames.invalidateFx;
		return;
	}

	const incoming = yield* createActorVisualFx({
		frames,
		item,
		palette,
		size,
		textures,
	});
	incoming.opacity = 0;
	actor.visuals.add(incoming);
	actor.pendingVisual = incoming;
	actor.visualLayer.add(incoming.container);
	if (superseded !== null) {
		actor.visuals.delete(superseded);
		yield* destroyActorVisualFx(superseded);
	}

	const ownsIncomingFn = () =>
		!actor.closed &&
		actor.visualTransitionGeneration === generation &&
		actor.pendingVisual === incoming;

	yield* whenVisualReadyFx({
		visual: incoming,
		onCancelFn: () => {
			if (!ownsIncomingFn()) return;
			actor.pendingVisual = null;
			actor.visuals.delete(incoming);
			runSyncFn(destroyActorVisualFx(incoming));
			runSyncFn(frames.invalidateFx);
		},
		onReadyFn: () => {
			if (!ownsIncomingFn()) return;
			actor.currentVisual = incoming;
			actor.pendingVisual = null;
			const outgoing = [
				...actor.visuals,
			].filter((visual) => visual !== incoming);
			runSyncFn(
				crossfadeArtworkFx({
					actor,
					onCompleteFn: () => {
						if (actor.closed) return;
						for (const visual of outgoing) {
							actor.visuals.delete(visual);
							runSyncFn(destroyActorVisualFx(visual));
						}
						incoming.opacity = 1;
						runSyncFn(frames.invalidateFx);
					},
				}),
			);
		},
	});
});

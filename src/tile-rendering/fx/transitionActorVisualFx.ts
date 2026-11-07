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
			readonly onCancelFn?: () => void;
			readonly onCompleteFn: () => void;
		}) => Effect.Effect<void>;
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: ScenePalette;
		readonly size: number;
		readonly textures: TextureStore;
	}
}

const publishPendingVisualFx = Effect.fn("publishPendingVisualFx")(function* (
	props: Pick<transitionActorVisualFx.Props, "actor" | "crossfadeArtworkFx" | "frames">,
	animate = true,
): Effect.fn.Return<void> {
	const { actor, crossfadeArtworkFx, frames } = props;
	const incoming = actor.pendingVisual;
	if (actor.closed || incoming === null || incoming.textureState !== "ready") return;
	const outgoing = [
		...actor.visuals,
	].filter((visual) => visual !== incoming);
	// A retained face can reverse the live blend. A third distinct face waits for it
	// to settle, so newer targets replace one pending face rather than extend history.
	if (animate && outgoing.some((visual) => visual !== actor.currentVisual)) return;
	actor.currentVisual = incoming;
	actor.pendingVisual = null;
	const context = yield* Effect.context();
	const runSyncFn = Effect.runSyncWith(context);
	const finishFx = Effect.fn("publishPendingVisualFx.finishFx")(function* (
		continueTransitions: boolean,
	) {
		if (actor.closed) return;
		for (const visual of outgoing) {
			actor.visuals.delete(visual);
			yield* destroyActorVisualFx(visual);
		}
		incoming.opacity = 1;
		yield* frames.invalidateFx;
		yield* publishPendingVisualFx(props, continueTransitions);
	});
	if (!animate) return yield* finishFx(false);
	yield* crossfadeArtworkFx({
		actor,
		onCancelFn: () => runSyncFn(finishFx(false)),
		onCompleteFn: () => runSyncFn(finishFx(true)),
	});
});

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

	const retained = [
		...actor.visuals,
	].find(
		(visual) => visual.textureState === "ready" && isSameTileActorArtworkFn(visual.item, item),
	);
	const incoming =
		retained ??
		(yield* createActorVisualFx({
			frames,
			item,
			palette,
			size,
			textures,
		}));
	if (retained === undefined) {
		incoming.opacity = 0;
		actor.visuals.add(incoming);
		actor.visualLayer.add(incoming.container);
	} else
		yield* updateActorVisualFx({
			item,
			palette,
			size,
			visual: incoming,
		});
	actor.pendingVisual = incoming;
	if (superseded !== null && superseded !== incoming) {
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
			runSyncFn(
				publishPendingVisualFx({
					actor,
					crossfadeArtworkFx,
					frames,
				}),
			);
		},
	});
});

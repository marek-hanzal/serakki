import { Effect } from "effect";
import { Vector3 } from "three/webgpu";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { LocateRequestSchema } from "~/game-scene/schema/LocateRequestSchema";
import type { LocatedItemSchema } from "~/game-scene/schema/LocatedItemSchema";
import { PresentationRuntime } from "~/game-scene/service/PresentationRuntime";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";

interface Props {
	readonly application: SceneApplication;
	readonly board: GameViewSchema.Board | undefined;
	readonly query: LocateRequestSchema.Type;
}

/** Resolves the live canonical actor's transformed visible center without owning scene lifetime. */
export const locateBoardItemFx = Effect.fn("locateBoardItemFx")(function* ({
	application,
	board,
	query,
}: Props) {
	const actorStore = yield* MainActorStore;
	const presentation = yield* PresentationRuntime;
	const animator = yield* ActorAnimator;
	const canvas = application.canvas;
	if (!canvas.isConnected) return null;
	if (board?.space !== query.space || board.spaceUid !== query.spaceUid) return null;
	let selected:
		| {
				readonly actor: TileActor;
				readonly item: TileActorItem;
		  }
		| undefined;
	let nearest = Number.POSITIVE_INFINITY;
	for (const item of actorStore.canonicalItems.values()) {
		if (
			// biome-ignore lint/plugin/review-long-condition: Locate filters canonical Items by definition and Space, and restricts identity only when the caller supplied one.
			item.itemUid !== query.itemUid ||
			item.location.space !== query.space ||
			(query.itemId !== undefined && item.id !== query.itemId)
		)
			continue;
		const actor = actorStore.actors.get(item.id);
		if (
			// biome-ignore lint/plugin/review-long-condition: Locate can frame only the live actor with the exact ready visual for the current canonical Item.
			actor === undefined ||
			actor.closed ||
			!actor.container.visible ||
			actor.opacity <= 0 ||
			actor.item.itemUid !== item.itemUid ||
			actor.currentVisual.item.itemUid !== item.itemUid ||
			actor.currentVisual.textureState !== "ready"
		)
			continue;
		const distance =
			(item.location.position.x + 0.5 - query.near.x) ** 2 +
			(item.location.position.y + 0.5 - query.near.y) ** 2;
		if (distance < nearest) {
			selected = {
				actor,
				item,
			};
			nearest = distance;
		}
	}
	if (selected === undefined) return null;
	const { actor, item } = selected;
	actor.lifecycleLayer.position.set(
		actor.size * tileArtworkGroundAnchor - actor.grabOffset.x,
		actor.size * tileArtworkGroundAnchor - actor.grabOffset.y,
		0,
	);
	const primary = actor.currentVisual.primary;
	primary.updateWorldMatrix(true, false);
	if (primary.geometry.boundingBox === null) primary.geometry.computeBoundingBox();
	const center = new Vector3();
	const bounds = actor.currentVisual.alphaBounds;
	if (bounds === undefined) primary.geometry.boundingBox?.getCenter(center);
	else
		center.set((bounds.left + bounds.right) / 2 - 0.5, 1 - (bounds.top + bounds.bottom) / 2, 0);
	center.applyMatrix4(primary.matrixWorld);
	const point = application.projectFn({
		x: center.x,
		y: -center.y,
		z: center.z,
	});
	return {
		itemId: item.id,
		itemUid: item.itemUid,
		x: point.x / application.screen.width,
		y: point.y / application.screen.height,
		cell: {
			...item.location.position,
		},
		moving:
			(yield* presentation.isTravelingFx(actor)) ||
			(yield* animator.isChannelActiveFx(actor, "pose")),
	} satisfies LocatedItemSchema.Type;
});

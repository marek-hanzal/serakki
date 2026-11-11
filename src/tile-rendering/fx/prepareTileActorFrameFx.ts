import { Effect } from "effect";
import type { Quaternion } from "three/webgpu";
import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";
import { updateActorOcclusionFx } from "~/tile-rendering/fx/updateActorOcclusionFx";
import type { TileActor } from "~/tile-rendering/type/TileActor";

/** Prepares one retained actor's native pose and draw policy before physical light sampling. */
export const prepareTileActorFrameFx = Effect.fnUntraced(function* ({
	actor,
	billboardQuaternion,
	shadows,
}: {
	readonly actor: TileActor;
	readonly billboardQuaternion: Quaternion;
	readonly shadows: boolean;
}) {
	yield* updateActorOcclusionFx(actor);
	const foreground = actor.dragging || actor.container.position.z > 0;
	const raisedOrder = foreground ? 15000 : 0;
	const renderOrder = actor.dragging ? 20000 : raisedOrder;
	actor.lifecycleLayer.position.set(
		actor.size * tileArtworkGroundAnchor - actor.grabOffset.x,
		actor.size * tileArtworkGroundAnchor - actor.grabOffset.y,
		0,
	);
	actor.progressBar.quaternion.copy(billboardQuaternion);
	actor.progressBar.scale.y = -Math.abs(actor.progressBar.scale.y);
	actor.progressBar.renderOrder = foreground ? renderOrder + 5 : 10000;
	actor.progressBar.material.opacity =
		actor.opacity * actor.assistanceOpacity * actor.feedbackOpacity;
	for (const visual of actor.visuals) {
		visual.container.quaternion.copy(billboardQuaternion);
		visual.container.scale.y = -1;
		// Zero-alpha faces skip lighting, so hide their retained optical siblings together.
		visual.container.visible = actor.opacity * visual.opacity > 0;
		visual.primaryOcclusion.visible &&= shadows;
		visual.primary.visible = visual.textureState === "ready";
		// Raised artwork must cover world optics in their pass; a held Item stays above other lifts.
		visual.primary.layers.set(foreground ? 1 : 0);
		visual.primary.renderOrder = renderOrder;
		visual.primary.material.depthTest = !foreground;
		visual.primary.material.depthWrite = !foreground;
		visual.primary.material.opacity =
			actor.opacity * actor.assistanceOpacity * actor.feedbackOpacity * visual.opacity;
	}
});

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
	actor.lifecycleLayer.position.set(
		actor.size * tileArtworkGroundAnchor - actor.grabOffset.x,
		actor.size * tileArtworkGroundAnchor - actor.grabOffset.y,
		0,
	);
	actor.progressBar.quaternion.copy(billboardQuaternion);
	actor.progressBar.scale.y = -Math.abs(actor.progressBar.scale.y);
	actor.progressBar.renderOrder = actor.dragging ? 20005 : 10000;
	actor.progressBar.material.opacity =
		actor.opacity * actor.assistanceOpacity * actor.feedbackOpacity;
	for (const visual of actor.visuals) {
		visual.container.quaternion.copy(billboardQuaternion);
		visual.container.scale.y = -1;
		// Zero-alpha faces skip lighting, so hide their retained optical siblings together.
		visual.container.visible = actor.opacity * visual.opacity > 0;
		visual.primaryOcclusion.visible &&= shadows;
		visual.primary.visible = visual.textureState === "ready";
		// The existing foreground pass lifts a held image above all other Items without another target.
		visual.primary.layers.set(actor.dragging ? 1 : 0);
		visual.primary.renderOrder = actor.dragging ? 20000 : 0;
		visual.primary.material.depthTest = !actor.dragging;
		visual.primary.material.depthWrite = !actor.dragging;
		visual.badge.renderOrder = actor.dragging ? 20004 : 10000;
		visual.primary.material.opacity =
			actor.opacity * actor.assistanceOpacity * actor.feedbackOpacity * visual.opacity;
		visual.badge.material.opacity = visual.primary.material.opacity;
	}
});

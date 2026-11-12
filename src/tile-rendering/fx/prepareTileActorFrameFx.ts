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
	foregroundOrder = 0,
}: {
	readonly actor: TileActor;
	readonly billboardQuaternion: Quaternion;
	readonly shadows: boolean;
	readonly foregroundOrder?: number;
}) {
	yield* updateActorOcclusionFx(actor);
	const foreground = actor.dragging || actor.container.position.z > 0;
	const raisedOrder = foreground ? 15000 : 0;
	// Keep one actor’s erase, emission, Glow and progress draws together before the next face.
	const renderOrder = (actor.dragging ? 20000 : raisedOrder) + foregroundOrder * 8;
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
		// Raised faces retain atmosphere bloom; a separate silhouette erases world optics below.
		visual.primary.layers.set(foreground ? 2 : 0);
		visual.primary.renderOrder = renderOrder;
		visual.primary.material.depthTest = !foreground;
		visual.primary.material.depthWrite = !foreground;
		visual.primary.material.opacity =
			actor.opacity * actor.assistanceOpacity * actor.feedbackOpacity * visual.opacity;
		const mask = visual.opticalOcclusion;
		mask.visible = foreground && visual.primary.visible;
		mask.position.copy(visual.primary.position);
		mask.scale.copy(visual.primary.scale);
		mask.renderOrder = renderOrder;
		mask.material.opacity = visual.primary.material.opacity;
		if (mask.material.map !== visual.primary.material.map) {
			mask.material.map = visual.primary.material.map;
			mask.material.needsUpdate = true;
		}
	}
});

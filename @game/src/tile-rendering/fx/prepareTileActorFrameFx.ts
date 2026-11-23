import { Effect } from "effect";
import type { Quaternion } from "three/webgpu";
import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";
import { dragAssistanceDimAlpha } from "~/tile-rendering/constant/dragAssistanceDimAlpha";
import type { TileActor } from "~/tile-rendering/type/TileActor";

/** The original blurred contact stays independent of physical light and source shadow masks. */
const updateActorOcclusionFx = (actor: TileActor) =>
	Effect.sync(() => {
		const factor = Math.max(0, Math.min(1, actor.dragOcclusion));
		const contact = Math.max(
			0,
			1 - Math.max(0, actor.container.position.z) / Math.max(1, actor.size * 0.1),
		);
		const assistance = Math.max(
			0,
			Math.min(
				1,
				(actor.assistanceOpacity - dragAssistanceDimAlpha) / (1 - dragAssistanceDimAlpha),
			),
		);
		for (const visual of actor.visuals) {
			const artwork = visual.artworkLayout,
				mask = visual.mask,
				mesh = visual.primaryOcclusion;
			const color = Number.parseInt(
				(visual.item.lighting?.occlusionColor ?? DefaultItemLighting.occlusionColor).slice(1),
				16,
			);
			mesh.visible = !visual.closed && mask !== undefined && color !== 0xffffff && contact > 0;
			if (!mesh.visible || mask === undefined || artwork === undefined) continue;
			mesh.material.color.setRGB(
				((color >> 16) & 255) / 255,
				((color >> 8) & 255) / 255,
				(color & 255) / 255,
			);
			mesh.material.opacity =
				0.8 * (1 - 0.45 * factor) * contact * assistance * actor.opacity * visual.opacity;
			if (visual.occlusionPose?.artwork === artwork && visual.occlusionPose.factor === factor)
				continue;
			const spread = artwork.size * (0.02 + 0.04 * factor),
				size = artwork.size + 2 * spread;
			mesh.scale.set(
				size * (1 + (2 * mask.padding) / mask.width),
				size * (1 + (2 * mask.padding) / mask.height),
				1,
			);
			mesh.position.set(
				visual.primary.position.x,
				visual.primary.position.y -
					spread -
					visual.size * (0.0025 + 0.01 * factor) -
					(size * mask.padding) / mask.height,
				-1,
			);
			visual.occlusionPose = {
				artwork,
				factor,
			};
		}
	});

/** Prepares one retained actor's native pose and draw policy before physical light sampling. */
export const prepareTileActorFrameFx = Effect.fnUntraced(function* ({
	actor,
	billboardQuaternion,
	shadows,
	drawOrder = 0,
}: {
	readonly actor: TileActor;
	readonly billboardQuaternion: Quaternion;
	readonly shadows: boolean;
	readonly drawOrder?: number;
}) {
	yield* updateActorOcclusionFx(actor);
	const foreground = actor.dragging || actor.container.position.z > 0;
	// Keep one actor’s erase, emission, Glow and progress draws together before the next face.
	const renderOrder = drawOrder * 8;
	actor.lifecycleLayer.position.set(
		actor.size * tileArtworkGroundAnchor - actor.grabOffset.x,
		actor.size * tileArtworkGroundAnchor - actor.grabOffset.y,
		0,
	);
	actor.progressBar.quaternion.copy(billboardQuaternion);
	actor.progressBar.scale.y = -Math.abs(actor.progressBar.scale.y);
	actor.progressBar.renderOrder = renderOrder + 5;
	actor.progressBar.material.opacity =
		actor.opacity * actor.assistanceOpacity * actor.feedbackOpacity;
	for (const visual of actor.visuals) {
		visual.container.quaternion.copy(billboardQuaternion);
		visual.container.scale.y = -1;
		// Zero-alpha faces skip lighting, so hide their retained optical siblings together.
		visual.container.visible = actor.opacity * visual.opacity > 0;
		visual.primaryOcclusion.visible &&= shadows;
		visual.primary.visible = visual.textureState === "ready";
		// Surface depth remains native while every face erases earlier optical draws separately.
		visual.primary.layers.set(foreground ? 2 : 0);
		visual.primary.renderOrder = renderOrder;
		visual.primary.material.depthTest = !foreground;
		visual.primary.material.depthWrite = !foreground;
		visual.primary.material.opacity =
			actor.opacity * actor.assistanceOpacity * actor.feedbackOpacity * visual.opacity;
		const mask = visual.opticalOcclusion;
		mask.visible = visual.primary.visible;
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

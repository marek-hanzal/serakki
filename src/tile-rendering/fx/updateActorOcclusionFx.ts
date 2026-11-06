import { Effect } from "effect";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";
import { dragAssistanceDimAlpha } from "~/tile-rendering/constant/dragAssistanceDimAlpha";

/** The original blurred contact stays independent of physical light and source shadow masks. */
export const updateActorOcclusionFx = Effect.fnUntraced(function* (actor: TileActor) {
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
			mask = visual.occlusionMask,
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

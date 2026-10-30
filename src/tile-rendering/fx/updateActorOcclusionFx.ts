import { Effect } from "effect";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { dragAssistanceDimAlpha } from "~/tile-rendering/constant/dragAssistanceDimAlpha";

/** Projects drag feedback onto contact shadows without moving Item artwork. */
export const updateActorOcclusionFx = Effect.fnUntraced(function* (actor: PixiTileActor) {
	yield* Effect.sync(() => {
		const factor = Math.max(0, Math.min(1, actor.dragOcclusion));
		const assistance = Math.max(
			0,
			Math.min(
				1,
				(actor.lifecycleLayer.alpha - dragAssistanceDimAlpha) /
					(1 - dragAssistanceDimAlpha),
			),
		);
		const alpha = 0.8 * (1 - 0.45 * factor) * assistance;
		for (const visual of actor.visuals) {
			const artwork = visual.artworkLayout;
			if (artwork === undefined || visual.container.destroyed) continue;
			const applied = visual.occlusionPose;
			if (visual.primaryOcclusion.alpha !== alpha) visual.primaryOcclusion.alpha = alpha;
			if (visual.compositeOcclusion.alpha !== alpha) visual.compositeOcclusion.alpha = alpha;
			if (applied?.artwork === artwork && applied.factor === factor) continue;
			const spread = artwork.size * (0.02 + 0.04 * factor);
			for (const [sprite, position] of [
				[
					visual.primaryOcclusion,
					artwork.inset,
				],
				[
					visual.compositeOcclusion,
					artwork.secondaryInset,
				],
			] as const) {
				sprite.position.set(
					position - spread,
					position - spread + visual.size * (0.0025 + 0.01 * factor),
				);
				sprite.width = sprite.height = artwork.size + spread * 2;
			}
			visual.occlusionPose = {
				artwork,
				factor,
			};
		}
	});
});

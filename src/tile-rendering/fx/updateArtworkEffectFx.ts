import { Effect } from "effect";
import type { Sprite } from "pixi.js";
import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";

/** Applies identical authored tint, alpha and tile-relative bounds in Board and Editor previews. */
export const updateArtworkEffectFx = Effect.fn("updateArtworkEffectFx")(
	({
		effect,
		size,
		sprite,
	}: {
		readonly effect: NonNullable<TileActorVisual["effect"]>;
		readonly size: number;
		readonly sprite: Sprite;
	}) =>
		Effect.sync(() => {
			sprite.anchor.set(0.5);
			sprite.position.set(
				size / 2 + (size * effect.offsetX) / 100,
				size / 2 + (size * effect.offsetY) / 100,
			);
			sprite.width = size * effect.scale;
			sprite.height = size * effect.scale;
			sprite.tint = effect.color;
			sprite.alpha = effect.intensity;
			sprite.blendMode = effect.blend;
		}),
);

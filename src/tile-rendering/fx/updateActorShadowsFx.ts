import { Effect } from "effect";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import type { ArtworkShadowLighting } from "~/tile-rendering/type/ArtworkShadowLighting";
import { updateArtworkShadowFx } from "~/tile-rendering/fx/updateArtworkShadowFx";

/** Actor-owned lift and lighting apply to every current, retained and loading visual revision. */
export const updateActorShadowsFx = Effect.fn("updateActorShadowsFx")(
	(actor: PixiTileActor, lift: number, lighting: ArtworkShadowLighting = actor.shadowLighting) =>
		Effect.gen(function* () {
			actor.shadowLift = lift;
			actor.shadowLighting = lighting;
			for (const visual of actor.visuals) {
				if (visual.shadowLift === lift && visual.shadowLighting === lighting) continue;
				visual.shadowLift = lift;
				visual.shadowLighting = lighting;
				yield* updateArtworkShadowFx(visual);
			}
		}),
);

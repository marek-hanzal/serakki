import type { Effect } from "effect";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { ArtworkShadowLighting } from "~/tile-rendering/type/ArtworkShadowLighting";

/** Bounded presentation interpolation; it never extrapolates beyond committed engine time. */
export interface BoardShadowLighting {
	readonly readFn: () => ArtworkShadowLighting;
	readonly setTimeFx: (time: GameTimeSchema.Type) => Effect.Effect<void>;
	readonly refreshFx: Effect.Effect<void>;
	readonly closeFx: Effect.Effect<void>;
}

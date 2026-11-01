import type { Effect } from "effect";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";

/** Bounded presentation interpolation; it never extrapolates beyond committed engine time. */
export interface BoardLighting {
	readonly readFn: () => AtmosphereLighting;
	readonly readBackgroundFn: () => readonly AtmosphereBackgroundSample[];
	readonly setTimeFx: (
		time: GameTimeSchema.Type,
		simulationElapsedMs?: number,
	) => Effect.Effect<void>;
	/** Synchronous settled appearance for immutable captures; creates no live handoff. */
	readonly setStaticTimeFx: (time: GameTimeSchema.Type) => Effect.Effect<void>;
	readonly refreshFx: Effect.Effect<void>;
	readonly closeFx: Effect.Effect<void>;
}

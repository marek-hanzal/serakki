import type { Effect } from "effect";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";

/** Bounded presentation interpolation; it never extrapolates beyond committed engine time. */
export interface BoardLighting {
	readonly readFn: () => AtmosphereLighting;
	readonly readBackgroundFn: () => readonly AtmosphereBackgroundSample[];
	/** The accepted clock and environment have reached their display endpoint. */
	readonly isClockSettledFx: Effect.Effect<boolean>;
	/** Accepts one applied publication; Board identity and committed steps own the clock policy. */
	readonly applyFrameFx: (frame: GameSceneFrame) => Effect.Effect<void>;
	/** Explicit authoring clock; live scenes use applyFrameFx instead of supplying elapsed budgets. */
	readonly setTimeFx: (time: GameTimeSchema.Type) => Effect.Effect<void>;
	/** Settles a new Board or immutable capture at its committed environment without a live handoff. */
	readonly setStaticTimeFx: (time: GameTimeSchema.Type) => Effect.Effect<void>;
	readonly refreshFx: Effect.Effect<void>;
	/** Presentation-only arc tuning in degrees above the Board; 90 is vertical. */
	readonly setCelestialMaterialArcTiltFx: (degrees: number) => Effect.Effect<void>;
	readonly closeFx: Effect.Effect<void>;
}

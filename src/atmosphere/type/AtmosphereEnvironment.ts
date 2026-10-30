import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Immutable view of one Space's authored environment and optional canonical transition. */
export interface AtmosphereEnvironment {
	readonly atmosphereUid?: IdSchema.Type;
	readonly lighting?: AtmosphereLightingSchema.Type;
	readonly transition?: {
		readonly from?: AtmosphereLightingSchema.Type;
		readonly progress: number;
		readonly sweep: AtmosphereSweepSchema.Type;
	};
}

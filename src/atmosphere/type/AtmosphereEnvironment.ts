import type { AtmosphereTransitionBlendSchema } from "~/atmosphere/schema/AtmosphereTransitionBlendSchema";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Immutable view of one Space's authored environment and optional canonical transition. */
export interface AtmosphereEnvironment {
	readonly atmosphereUid?: IdSchema.Type;
	readonly lighting?: AtmosphereLightingSchema.Type;
	readonly transition?: {
		readonly from?: AtmosphereLightingSchema.Type;
		readonly blend?: AtmosphereEnvironment.Blend;
		readonly progress: number;
		readonly sweep: AtmosphereSweepSchema.Type;
	};
}

export namespace AtmosphereEnvironment {
	export interface Blend {
		readonly source: AtmosphereTransitionBlendSchema.Type;
		readonly atmospheres: readonly {
			readonly lighting?: AtmosphereLightingSchema.Type;
			readonly weight: number;
		}[];
		readonly front?: {
			readonly from?: AtmosphereLightingSchema.Type;
			readonly to?: AtmosphereLightingSchema.Type;
			readonly progress: number;
			readonly sweep: AtmosphereSweepSchema.Type;
			readonly weight: number;
		};
	}
}

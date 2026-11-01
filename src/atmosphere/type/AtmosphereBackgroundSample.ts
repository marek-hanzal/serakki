import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";

/** Whole-appearance weights, including color-only and hidden/black endpoints. */
export interface AtmosphereBackgroundSample {
	readonly background?: AtmosphereBackgroundSchema.Type;
	readonly weight: number;
}

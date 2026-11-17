import type { LightFalloffSchema } from "~/lighting/schema/LightFalloffSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { Light } from "~/lighting/type/Light";

/** A source in continuous Board-cell coordinates, grouped by its physical owner. */
export interface PointLight extends Light {
	readonly ownerId: IdSchema.Type;
	readonly x: number;
	readonly y: number;
	readonly radius: number;
	readonly falloff: LightFalloffSchema.Type;
	readonly saturation: number;
	/** Optional artwork response; physical-only light queries do not require material settings. */
	readonly itemTint?: Light;
	/** Extra virtual height in Board cells for artwork incidence/reflection; physical light stays 2D. */
	readonly surfaceLift?: number;
}

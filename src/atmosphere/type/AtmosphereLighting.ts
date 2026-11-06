import type { BodyShadowSchema } from "~/lighting/schema/BodyShadowSchema";
import type { Light } from "~/lighting/type/Light";

/** Resolved presentation values; receiver-specific ambient shares one clock and brightness limit. */
export interface AtmosphereLighting {
	readonly fog?: {
		readonly ambientColor: number;
		readonly density: number;
		readonly height: number;
	};
	readonly boardOcclusionColor: number;
	readonly bloom: number;
	readonly board: Light;
	readonly items: Light;
	readonly maxBrightness: number;
	readonly saturation: number;
	readonly bodies: readonly BodyShadowSchema.Type[];
	readonly shadowCapacity: number;
}

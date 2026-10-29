import type { Light } from "~/lighting/type/Light";

/** Resolved presentation values; receiver-specific ambient shares one clock and brightness limit. */
export interface AtmosphereLighting {
	readonly board: Light;
	readonly items: Light;
	readonly maxBrightness: number;
}

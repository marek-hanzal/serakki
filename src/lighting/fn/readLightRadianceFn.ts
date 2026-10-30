import type { Light } from "~/lighting/type/Light";
import type { LightRadiance } from "~/lighting/type/LightRadiance";

/** Authored display colors decode with the same 2.2 response as artwork; energy accumulates in linear light. */
export const readLightRadianceFn = ({ color, intensity }: Light): LightRadiance => ({
	red: (((color >> 16) & 255) / 255) ** 2.2 * intensity,
	green: (((color >> 8) & 255) / 255) ** 2.2 * intensity,
	blue: ((color & 255) / 255) ** 2.2 * intensity,
});

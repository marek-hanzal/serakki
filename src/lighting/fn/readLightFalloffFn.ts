import { LightFalloffProfiles } from "~/lighting/constant/LightFalloffProfiles";
import type { LightFalloffSchema } from "~/lighting/schema/LightFalloffSchema";

/** A bounded authored profile, identical to the generated GPU polynomial. */
export const readLightFalloffFn = (
	distance: number,
	radius: number,
	profile: LightFalloffSchema.Type,
): number => {
	if (distance >= radius) return 0;
	const d = Math.max(0, distance),
		t = d / radius;
	const preset = LightFalloffProfiles[profile];
	let value = 0;
	for (let index = preset.coefficients.length - 1; index >= 0; index--)
		value = value * t + preset.coefficients[index];
	return Math.max(0, value) / (preset.inverseSquare ? 1 + d * d : 1);
};

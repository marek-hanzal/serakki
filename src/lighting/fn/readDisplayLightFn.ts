import type { Light } from "~/lighting/type/Light";
import type { LightRadiance } from "~/lighting/type/LightRadiance";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";

/** Bounds incident light before material response, preserving the artwork's authored contrast at any source power. */
export const readDisplayLightFn = ({
	ambient,
	unshadowed,
	maxBrightness,
}: {
	readonly ambient: Light;
	readonly unshadowed: LightRadiance;
	readonly maxBrightness: number;
}): LightRadiance => {
	const { red, green, blue } = readLightRadianceFn(ambient);
	const ceiling = maxBrightness ** 2.2;
	const ambientPeak = Math.max(red, green, blue);
	const ambientScale = ambientPeak > ceiling ? ceiling / ambientPeak : 1;
	const budget = Math.max(0, ceiling - ambientPeak * ambientScale);
	const peak = Math.max(unshadowed.red, unshadowed.green, unshadowed.blue);
	const knee = budget * 0.7;
	const shoulder = budget - knee;
	let gain = 0;
	if (budget > 0)
		gain =
			peak <= knee
				? 1
				: (knee + (shoulder * (peak - knee)) / (shoulder + peak - knee)) / peak;
	return {
		red: red * ambientScale + unshadowed.red * gain,
		green: green * ambientScale + unshadowed.green * gain,
		blue: blue * ambientScale + unshadowed.blue * gain,
	};
};

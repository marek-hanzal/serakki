import type { Light } from "~/lighting/type/Light";
import type { LightRadiance } from "~/lighting/type/LightRadiance";

/** Display response shared by Item tints and the GPU field. Reserves ambient and limits summed light without changing its hue. */
export const readLightColorFn = ({
	ambient,
	unshadowed,
	maxBrightness,
}: {
	readonly ambient: Light;
	readonly unshadowed: LightRadiance;
	readonly maxBrightness: number;
}): number => {
	const red = (((ambient.color >> 16) & 255) / 255) * ambient.intensity;
	const green = (((ambient.color >> 8) & 255) / 255) * ambient.intensity;
	const blue = ((ambient.color & 255) / 255) * ambient.intensity;
	const ambientPeak = Math.max(red, green, blue);
	const ambientScale = ambientPeak > maxBrightness ? maxBrightness / ambientPeak : 1;
	const floor = ambientPeak * ambientScale;
	const budget = Math.max(0, maxBrightness - floor);
	const peak = Math.max(unshadowed.red, unshadowed.green, unshadowed.blue);
	const knee = budget * 0.7;
	const shoulder = budget - knee;
	let gain = 0;
	if (budget > 0)
		gain =
			peak <= knee
				? 1
				: (knee + (shoulder * (peak - knee)) / (shoulder + peak - knee)) / peak;
	return (
		(Math.round((red * ambientScale + unshadowed.red * gain) * 255) << 16) |
		(Math.round((green * ambientScale + unshadowed.green * gain) * 255) << 8) |
		Math.round((blue * ambientScale + unshadowed.blue * gain) * 255)
	);
};

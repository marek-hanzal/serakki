import type { Light } from "~/lighting/type/Light";
import type { LightRadiance } from "~/lighting/type/LightRadiance";
import { readDisplayLightFn } from "~/lighting/fn/readDisplayLightFn";

/** Ground display response and canonical white-surface sample. Reserves ambient and bounds local light without using shadow capacity. */
export const readLightColorFn = ({
	ambient,
	unshadowed,
	maxBrightness,
	saturation = 1,
}: {
	readonly ambient: Light;
	readonly unshadowed: LightRadiance;
	readonly maxBrightness: number;
	readonly saturation?: number;
}): number => {
	const light = readDisplayLightFn({
		ambient,
		unshadowed,
		maxBrightness,
	});
	const gray = light.red * 0.2126 + light.green * 0.7152 + light.blue * 0.0722;
	const red = Math.max(0, gray + (light.red - gray) * saturation);
	const green = Math.max(0, gray + (light.green - gray) * saturation);
	const blue = Math.max(0, gray + (light.blue - gray) * saturation);
	const ceiling = maxBrightness ** 2.2;
	const peak = Math.max(red, green, blue);
	const gain = peak > ceiling ? ceiling / peak : 1;
	return (
		(Math.round((red * gain) ** (1 / 2.2) * 255) << 16) |
		(Math.round((green * gain) ** (1 / 2.2) * 255) << 8) |
		Math.round((blue * gain) ** (1 / 2.2) * 255)
	);
};

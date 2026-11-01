import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import type { LightRadiance } from "~/lighting/type/LightRadiance";

const normalizeFn = (light: LightRadiance): LightRadiance => {
	const peak = Math.max(light.red, light.green, light.blue);
	return peak === 0
		? light
		: {
				red: light.red / peak,
				green: light.green / peak,
				blue: light.blue / peak,
			};
};

/** Color-only distance; normalize after summing HDR energy, never clip individual channels. CONFIG.md owns units and darkness. */
export const compareLightColorFn = ({
	total,
	color,
	tolerance,
}: {
	readonly total: LightRadiance;
	readonly color: string;
	readonly tolerance: number;
}): {
	readonly distance: number;
	readonly accepted: boolean;
} => {
	const target = normalizeFn(
		readLightRadianceFn({
			color: Number.parseInt(color.slice(1), 16),
			intensity: 1,
		}),
	);
	const light = normalizeFn(total);
	const distance = Math.hypot(
		light.red - target.red,
		light.green - target.green,
		light.blue - target.blue,
	);
	return {
		distance,
		accepted: distance <= tolerance,
	};
};

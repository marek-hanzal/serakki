import type { CelestialLight } from "~/lighting/type/CelestialLight";

/** Weighted sum of every Sun and Moon channel; a handoff passes its two endpoint weights. */
export const blendCelestialLightFn = (
	samples: readonly {
		readonly light: CelestialLight;
		readonly weight: number;
	}[],
): CelestialLight => {
	const channelFn = (channel: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7) =>
		samples.reduce((sum, { light, weight }) => sum + light[channel] * weight, 0);
	return [
		channelFn(0),
		channelFn(1),
		channelFn(2),
		channelFn(3),
		channelFn(4),
		channelFn(5),
		channelFn(6),
		channelFn(7),
	];
};

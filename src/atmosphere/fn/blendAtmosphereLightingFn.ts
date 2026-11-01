import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { Light } from "~/lighting/type/Light";

export namespace blendAtmosphereLightingFn {
	export interface Sample {
		readonly lighting: AtmosphereLighting;
		readonly weight: number;
	}
}

const blendLightFn = (
	samples: readonly blendAtmosphereLightingFn.Sample[],
	surface: "board" | "items",
): Light => {
	const intensity = samples.reduce(
		(sum, sample) => sum + sample.lighting[surface].intensity * sample.weight,
		0,
	);
	const channelFn = (shift: number) =>
		intensity === 0
			? 0
			: Math.round(
					(samples.reduce(
						(sum, { lighting, weight }) =>
							sum +
							(((lighting[surface].color >> shift) & 255) / 255) ** 2.2 *
								lighting[surface].intensity *
								weight,
						0,
					) /
						intensity) **
						(1 / 2.2) *
						255,
				);
	return {
		intensity,
		color: (channelFn(16) << 16) | (channelFn(8) << 8) | channelFn(0),
	};
};

/** Blends energy once, rounding RGB only at the final sample. Binary cycle/front interpolation shares this same calculation. */
export const blendAtmosphereLightingFn = (
	...args:
		| [
				from: AtmosphereLighting,
				to: AtmosphereLighting,
				progress: number,
		  ]
		| [
				samples: readonly blendAtmosphereLightingFn.Sample[],
		  ]
): AtmosphereLighting => {
	const weight = args.length === 1 ? 0 : Math.max(0, Math.min(1, args[2]));
	const samples =
		args.length === 1
			? args[0]
			: [
					{
						lighting: args[0],
						weight: 1 - weight,
					},
					{
						lighting: args[1],
						weight,
					},
				];
	const scalarFn = (field: "bloom" | "maxBrightness" | "saturation" | "shadowCapacity") =>
		samples.reduce((sum, sample) => sum + sample.lighting[field] * sample.weight, 0);
	const directions = new Map<number, number>();
	for (const { lighting, weight } of samples)
		for (const body of lighting.bodies)
			directions.set(
				body.angle % 360,
				(directions.get(body.angle % 360) ?? 0) + body.strength * weight,
			);
	return {
		board: blendLightFn(samples, "board"),
		items: blendLightFn(samples, "items"),
		bloom: scalarFn("bloom"),
		maxBrightness: scalarFn("maxBrightness"),
		saturation: scalarFn("saturation"),
		shadowCapacity: scalarFn("shadowCapacity"),
		bodies: [
			...directions,
		]
			.filter(([, strength]) => strength > 0)
			.map(([angle, strength]) => ({
				angle,
				strength: Math.min(1, strength),
			})),
	};
};

import { match, P } from "ts-pattern";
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
	const samples = match(args)
		.with(
			[
				P.array(),
			],
			([samples]) => samples,
		)
		.with(
			[
				P.any,
				P.any,
				P.number,
			],
			([from, to, progress]) => {
				const weight = Math.max(0, Math.min(1, progress));
				return [
					{
						lighting: from,
						weight: 1 - weight,
					},
					{
						lighting: to,
						weight,
					},
				];
			},
		)
		.exhaustive();
	const scalarFn = (field: "bloom" | "maxBrightness" | "saturation" | "shadowCapacity") =>
		samples.reduce((sum, sample) => sum + sample.lighting[field] * sample.weight, 0);
	const directions = new Map<
		string,
		{
			kind: "sun" | "moon";
			angle: number;
			strength: number;
		}
	>();
	const density = samples.reduce(
		(sum, { lighting, weight }) => sum + (lighting.fog?.density ?? 0) * weight,
		0,
	);
	// An absent endpoint fades extinction, never pulls the visible fog toward black or zero height.
	const fogChannelFn = (shift: number) =>
		density <= 0
			? 0
			: Math.round(
					(samples.reduce(
						(sum, { lighting, weight }) =>
							sum +
							(((lighting.fog?.ambientColor ?? 0) >> shift) & 255) ** 2.2 *
								(lighting.fog?.density ?? 0) *
								weight,
						0,
					) /
						density) **
						(1 / 2.2),
				);
	const occlusionChannelFn = (shift: number) =>
		Math.round(
			samples.reduce(
				(sum, { lighting, weight }) =>
					sum + (((lighting.boardOcclusionColor >> shift) & 255) / 255) ** 2.2 * weight,
				0,
			) **
				(1 / 2.2) *
				255,
		);
	for (const { lighting, weight } of samples)
		for (const body of lighting.bodies) {
			const key = `${body.kind}:${body.angle}`;
			directions.set(key, {
				...body,
				strength: (directions.get(key)?.strength ?? 0) + body.strength * weight,
			});
		}

	return {
		fog:
			density <= 0
				? undefined
				: {
						density,
						ambientColor:
							(fogChannelFn(16) << 16) | (fogChannelFn(8) << 8) | fogChannelFn(0),
						height:
							samples.reduce(
								(sum, { lighting, weight }) =>
									sum +
									(lighting.fog?.height ?? 0) *
										(lighting.fog?.density ?? 0) *
										weight,
								0,
							) / density,
					},
		boardOcclusionColor:
			(occlusionChannelFn(16) << 16) | (occlusionChannelFn(8) << 8) | occlusionChannelFn(0),
		board: blendLightFn(samples, "board"),
		items: blendLightFn(samples, "items"),
		bloom: scalarFn("bloom"),
		maxBrightness: scalarFn("maxBrightness"),
		saturation: scalarFn("saturation"),
		shadowCapacity: scalarFn("shadowCapacity"),
		bodies: [
			...directions.values(),
		]
			.filter(({ strength }) => strength > 0)
			.map((body) => ({
				...body,
				strength: Math.min(1, body.strength),
			})),
	};
};

import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { Light } from "~/lighting/type/Light";

const mixFn = (a: number, b: number, weight: number) => a + (b - a) * weight;
const mixLightFn = (a: Light, b: Light, weight: number): Light => {
	const intensity = mixFn(a.intensity, b.intensity, weight);
	const channelFn = (shift: number) =>
		intensity === 0
			? 0
			: Math.round(
					(mixFn(
						(((a.color >> shift) & 255) / 255) ** 2.2 * a.intensity,
						(((b.color >> shift) & 255) / 255) ** 2.2 * b.intensity,
						weight,
					) /
						intensity) **
						(1 / 2.2) *
						255,
				);
	return {
		color: (channelFn(16) << 16) | (channelFn(8) << 8) | channelFn(0),
		intensity,
	};
};

/** Interpolates energy rather than unweighted colors; a dark endpoint contributes no hue. */
export const blendAtmosphereLightingFn = (
	from: AtmosphereLighting,
	to: AtmosphereLighting,
	progress: number,
): AtmosphereLighting => {
	const weight = Math.max(0, Math.min(1, progress));
	const directions = new Map<number, number>();
	for (const [sample, strength] of [
		[
			from,
			1 - weight,
		],
		[
			to,
			weight,
		],
	] as const)
		for (const body of sample.bodies) {
			directions.set(
				body.angle % 360,
				(directions.get(body.angle % 360) ?? 0) + body.strength * strength,
			);
		}
	return {
		board: mixLightFn(from.board, to.board, weight),
		bloom: mixFn(from.bloom, to.bloom, weight),
		items: mixLightFn(from.items, to.items, weight),
		maxBrightness: mixFn(from.maxBrightness, to.maxBrightness, weight),
		saturation: mixFn(from.saturation, to.saturation, weight),
		shadowCapacity: mixFn(from.shadowCapacity, to.shadowCapacity, weight),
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

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { Light } from "~/lighting/type/Light";
import type { PointLight } from "~/lighting/type/PointLight";
import { readLightFalloffFn } from "~/lighting/fn/readLightFalloffFn";

/** One distance pass per receiver. Every fading face of one physical source is excluded together. */
export const readShadowFillFn = ({
	x,
	y,
	ambient,
	sources,
	capacity,
}: {
	readonly x: number;
	readonly y: number;
	readonly ambient: Light;
	readonly sources: readonly PointLight[];
	readonly capacity: number;
}): ReadonlyMap<IdSchema.Type, number> => {
	const energyFn = (light: Light) =>
		light.intensity *
		(Math.max((light.color >> 16) & 255, (light.color >> 8) & 255, light.color & 255) / 255) **
			2.2;
	let total = energyFn(ambient);
	const owners = new Map<IdSchema.Type, number>();
	for (const source of sources) {
		const distance = Math.hypot(x - source.x, y - source.y);
		const energy =
			distance >= source.radius
				? 0
				: energyFn(source) * readLightFalloffFn(distance, source.radius, source.falloff);
		total += energy;
		owners.set(source.ownerId, (owners.get(source.ownerId) ?? 0) + energy);
	}
	return new Map(
		[
			...owners,
		].map(([owner, energy]) => {
			const progress = Math.max(0, Math.min(1, (total - energy) / capacity));
			return [
				owner,
				progress * progress * (3 - 2 * progress),
			];
		}),
	);
};

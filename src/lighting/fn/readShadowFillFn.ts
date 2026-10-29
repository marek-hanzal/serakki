import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { Light } from "~/lighting/type/Light";
import type { PointLight } from "~/lighting/type/PointLight";
import { readLightFalloffFn } from "~/lighting/fn/readLightFalloffFn";

/** Other physical emitters fill a source's shadow; fading artwork revisions remain one emitter. */
export const readShadowFillFn = ({
	x,
	y,
	ambient,
	sources,
	capacity,
	sourceOwnerId,
}: {
	readonly x: number;
	readonly y: number;
	readonly ambient: Light;
	readonly sources: readonly PointLight[];
	readonly capacity: number;
	readonly sourceOwnerId: IdSchema.Type;
}): number => {
	let competing =
		(ambient.intensity *
			Math.max(
				(ambient.color >> 16) & 255,
				(ambient.color >> 8) & 255,
				ambient.color & 255,
			)) /
		255;
	for (const source of sources) {
		if (source.ownerId === sourceOwnerId) continue;
		competing +=
			(source.intensity *
				readLightFalloffFn(Math.hypot(x - source.x, y - source.y), source.radius) *
				Math.max(
					(source.color >> 16) & 255,
					(source.color >> 8) & 255,
					source.color & 255,
				)) /
			255;
	}
	const progress = Math.max(0, Math.min(1, competing / capacity));
	return progress * progress * (3 - 2 * progress);
};

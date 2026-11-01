import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { PointLight } from "~/lighting/type/PointLight";

/** Preserve source order; a standalone read only projects its requested Space. */
export const prepareLightingSourcesFn = (runtime: RuntimeSchema.Type, space?: IdSchema.Type) => {
	const bySpace = new Map<IdSchema.Type, PointLight[]>();
	for (const item of runtime.items) {
		const source = item.item.lighting?.source;
		if (
			item.location.scope !== "board" ||
			(space !== undefined && item.location.space !== space) ||
			source === undefined ||
			source.intensity === 0
		)
			continue;
		const light: PointLight = {
			id: item.id,
			ownerId: item.id,
			x: item.location.position.x + 0.5,
			y: item.location.position.y + 0.5,
			color: Number.parseInt(source.color.slice(1), 16),
			intensity: source.intensity,
			radius: source.radius,
			saturation: source.saturation,
		};
		const sources = bySpace.get(item.location.space);
		if (sources === undefined)
			bySpace.set(item.location.space, [
				light,
			]);
		else sources.push(light);
	}
	return bySpace;
};

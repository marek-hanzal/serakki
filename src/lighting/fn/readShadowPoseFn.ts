import type { ShadowOffsetSchema } from "~/lighting/schema/ShadowOffsetSchema";
import type { PointLight } from "~/lighting/type/PointLight";
import { readLightFalloffFn } from "~/lighting/fn/readLightFalloffFn";
/** Bounded Board-cell displacement of an upright image shadow, with continuous overhead alignment. */
export const readShadowPoseFn = ({
	x,
	y,
	offset,
	source,
}: {
	readonly x: number;
	readonly y: number;
	readonly offset?: ShadowOffsetSchema.Type;
	readonly source: Pick<PointLight, "x" | "y">;
}) => {
	const originX = x + (offset?.x ?? 0) / 100;
	const originY = y + (offset?.y ?? 0) / 100;
	const deltaX = originX - source.x;
	const deltaY = originY - source.y;
	const distance = Math.hypot(deltaX, deltaY);
	const directionX = distance === 0 ? 0 : deltaX / distance;
	const directionY = distance === 0 ? 0 : deltaY / distance;
	const displacement = (0.2 * distance) / Math.hypot(distance, 1.2);
	const proximity = readLightFalloffFn(Math.max(0, distance - 1), 4);
	return {
		x: originX + directionX * displacement,
		y: originY + directionY * displacement,
		alpha: 0.3 + 0.7 * proximity,
		softness: 1 - proximity,
	};
};

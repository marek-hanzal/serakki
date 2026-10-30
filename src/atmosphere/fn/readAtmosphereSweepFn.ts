import type { AtmosphereSamplePosition } from "~/atmosphere/type/AtmosphereSamplePosition";
import type { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";

/** The entire front enters and leaves within 0..1; coordinates are normalized to the Board, never the viewport. */
export const readAtmosphereSweepFn = (
	progress: number,
	sweep: AtmosphereSweepSchema.Type,
	position: AtmosphereSamplePosition,
): number => {
	const angle = ((sweep.angle ?? 0) * Math.PI) / 180;
	const dx = Math.cos(angle),
		dy = Math.sin(angle);
	const aspect = position.aspectRatio;
	const span = Math.abs(dx) * aspect + Math.abs(dy);
	const x = Math.max(0, Math.min(1, position.x)),
		y = Math.max(0, Math.min(1, position.y));
	const projected =
		(dx * x * aspect + dy * y - Math.min(0, dx) * aspect - Math.min(0, dy)) / span;
	const across = (-dy * x * aspect + dx * y) / Math.max(1, aspect);
	const bend =
		0.6 * Math.sin(across * Math.PI * 4 + 0.8) + 0.4 * Math.sin(across * Math.PI * 7 - 1.3);
	const coordinate = (projected + sweep.irregularity * (1 + bend)) / (1 + 2 * sweep.irregularity);
	const value =
		sweep.angle === null
			? progress
			: (progress * (1 + sweep.softness) - coordinate) / sweep.softness;
	const clamped = Math.max(0, Math.min(1, value));
	return clamped * clamped * (3 - 2 * clamped);
};

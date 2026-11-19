import type { PositionSchema } from "~/item-location/schema/PositionSchema";
import type { SpaceMaskSchema } from "~/space/schema/SpaceMaskSchema";

/** Applies one idempotent brush batch to the authored exclusions without touching Items. */
export const paintSpaceMaskFn = ({
	mask,
	positions,
	enabled,
}: {
	readonly mask: SpaceMaskSchema.Type;
	readonly positions: readonly PositionSchema.Type[];
	readonly enabled: boolean;
}): SpaceMaskSchema.Type => {
	const excluded = new Map(
		mask.map((position) => [
			`${position.x}:${position.y}`,
			position,
		]),
	);
	let changed = false;
	for (const position of positions) {
		const key = `${position.x}:${position.y}`;
		if (enabled) changed = excluded.delete(key) || changed;
		else if (!excluded.has(key)) {
			excluded.set(key, position);
			changed = true;
		}
	}
	return changed
		? [
				...excluded.values(),
			]
		: mask;
};

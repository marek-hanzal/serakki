import { SizeSchema } from "~/item-location/schema/SizeSchema";
import type { SpaceMaskSchema } from "~/space/schema/SpaceMaskSchema";

/** A valid resize forgets removed exclusions; newly added cells stay enabled. Items are never deleted. */
export const resizeSpaceMaskFn = ({
	mask,
	width,
	height,
}: {
	readonly mask: SpaceMaskSchema.Type;
	readonly width: number;
	readonly height: number;
}): SpaceMaskSchema.Type => {
	const size = SizeSchema.safeParse({
		width,
		height,
	});
	if (!size.success) return mask;
	const retained = mask.filter(({ x, y }) => x < size.data.width && y < size.data.height);
	return retained.length === mask.length ? mask : retained;
};

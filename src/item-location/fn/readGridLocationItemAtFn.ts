import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readGridLocationKeyFn } from "./readGridLocationKeyFn";

/** Reads the first canonical occupant at one exact grid cell. */
export const readGridLocationItemAtFn = ({
	items,
	location,
}: {
	readonly items: readonly RuntimeItemSchema.Type[];
	readonly location: BoardLocationSchema.Type;
}) => {
	const key = readGridLocationKeyFn(location);
	for (const item of items) {
		if (readGridLocationKeyFn(item.location) === key) return item;
	}
	return undefined;
};

import { readGridLocationKeyFn } from "~/item-location/fn/readGridLocationKeyFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

interface ReadEmptyLocationsProps<Location extends BoardLocationSchema.Type> {
	readonly locations: ReadonlyArray<Location>;
	readonly runtime: RuntimeSchema.Type;
}

/** Filters concrete locations down to unoccupied Board cells. */
export const readEmptyLocationsFn = <Location extends BoardLocationSchema.Type>({
	locations,
	runtime,
}: ReadEmptyLocationsProps<Location>) => {
	const available = new Set(locations.map(readGridLocationKeyFn));
	const spaces = new Set(locations.map((location) => location.space));
	// Placement needs membership for these cells, not a claim index for the entire world.
	for (const item of runtime.items) {
		if (available.size === 0) break;
		if (spaces.has(item.location.space)) available.delete(readGridLocationKeyFn(item.location));
	}
	const empty: Location[] = [];
	for (const location of locations) {
		if (available.has(readGridLocationKeyFn(location))) empty.push(location);
	}
	return empty;
};

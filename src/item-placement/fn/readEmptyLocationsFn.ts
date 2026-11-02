import { readGridLocationKeyFn } from "~/item-location/fn/readGridLocationKeyFn";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

interface ReadEmptyLocationsProps<Location extends BoardLocationSchema.Type> {
	readonly locations: ReadonlyArray<Location>;
	readonly runtime: RuntimeSchema.Type;
}

/** Filters concrete locations down to cells with neither an occupant nor a delivery return lease. */
export const readEmptyLocationsFn = <Location extends BoardLocationSchema.Type>({
	locations,
	runtime,
}: ReadEmptyLocationsProps<Location>) => {
	const available = new Set(locations.map(readGridLocationKeyFn));
	const spaces = new Set(locations.map((location) => location.space));
	// Placement needs membership for these cells, not a claim index for the entire world.
	// Delivery roots retain their origin lease through the same physical-root reader.
	for (const item of runtime.items) {
		if (available.size === 0) break;
		const origin = readPhysicalRootOriginFn(item.location);
		if (origin !== undefined && spaces.has(origin.space))
			available.delete(readGridLocationKeyFn(origin));
	}
	const empty: Location[] = [];
	for (const location of locations) {
		if (available.has(readGridLocationKeyFn(location))) empty.push(location);
	}
	return empty;
};

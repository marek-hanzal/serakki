import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";

/** Unlike query presence, this rule fact crosses enclosing Inventory ownership as well. */
export const readItemInStackFn = ({
	itemId,
	runtime,
}: {
	readonly itemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}): boolean => {
	const seen = new Set<IdSchema.Type>();
	let current = runtime.items.find(({ id }) => id === itemId);
	while (current !== undefined && !seen.has(current.id)) {
		seen.add(current.id);
		const location = current.location;
		if (location.scope === "stack") return true;
		if (location.scope === "input") {
			current = runtime.items.find(({ id }) => id === location.ownerItemId);
			continue;
		}
		if (location.scope === "job" || location.scope === "reserved") {
			const job = runtime.jobs.find(({ id }) => id === location.jobId);
			current = runtime.items.find(({ id }) => id === job?.ownerItemId);
			continue;
		}
		const origin = readPhysicalRootOriginFn(location);
		current =
			origin === undefined
				? undefined
				: runtime.items.find((item) =>
						Object.values(item.inventories ?? {}).includes(origin.space),
					);
	}
	return false;
};

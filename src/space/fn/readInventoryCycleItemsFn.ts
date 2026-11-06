import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";

/** Follow exact Inventory owners through Board cells and Delivery home leases. */
export const readInventoryCycleItemsFn = ({
	items,
	placement,
}: {
	readonly items: readonly RuntimeItemSchema.Type[];
	readonly placement?: {
		readonly item: RuntimeItemSchema.Type;
		readonly space: IdSchema.Type;
	};
}): ReadonlySet<RuntimeItemSchema.Type> => {
	const ownersBySpace = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
	for (const item of items) {
		if (item.inventories === undefined) continue;
		for (const space of Object.values(item.inventories ?? {}))
			if (!ownersBySpace.has(space)) ownersBySpace.set(space, item);
	}

	const cycleItems = new Set<RuntimeItemSchema.Type>();
	const settled = new Set<RuntimeItemSchema.Type>();
	const roots =
		placement === undefined
			? ownersBySpace.values()
			: [
					placement.item,
				];
	for (const root of roots) {
		if (settled.has(root)) continue;
		const path: RuntimeItemSchema.Type[] = [];
		const positions = new Map<RuntimeItemSchema.Type, number>();
		let owner: RuntimeItemSchema.Type | undefined = root;
		while (owner !== undefined && !settled.has(owner)) {
			const position = positions.get(owner);
			if (position !== undefined) {
				for (const item of path.slice(position)) cycleItems.add(item);
				break;
			}
			positions.set(owner, path.length);
			path.push(owner);
			const space: IdSchema.Type | undefined =
				placement?.item === owner
					? placement.space
					: readPhysicalRootOriginFn(owner.location)?.space;
			owner = space === undefined ? undefined : ownersBySpace.get(space);
		}
		for (const item of path) settled.add(item);
	}
	return cycleItems;
};

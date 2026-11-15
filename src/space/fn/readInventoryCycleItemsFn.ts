import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import type { SpaceInstanceSchema } from "~/space/schema/SpaceInstanceSchema";

/** Follow owner rows through canonical Board locations, including one proposed placement. */
export const readInventoryCycleItemsFn = ({
	items,
	spaces,
	placement,
}: {
	readonly items: readonly RuntimeItemSchema.Type[];
	readonly spaces: readonly SpaceInstanceSchema.Type[];
	readonly placement?: {
		readonly item: RuntimeItemSchema.Type;
		readonly space: RuntimeIdSchema.Type;
	};
}): ReadonlySet<RuntimeItemSchema.Type> => {
	const byId = new Map(
		items.map((item) => [
			item.id,
			item,
		]),
	);
	const ownersBySpace = new Map<number, RuntimeItemSchema.Type>();
	for (const row of spaces) {
		const owner = byId.get(row.ownerId);
		if (owner !== undefined && !ownersBySpace.has(row.id)) ownersBySpace.set(row.id, owner);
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
			const space: number =
				placement?.item === owner ? placement.space : owner.location.space;
			owner = ownersBySpace.get(space);
		}
		for (const item of path) settled.add(item);
	}
	return cycleItems;
};

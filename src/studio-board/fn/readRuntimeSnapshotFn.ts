import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSnapshotSchema } from "~/studio-board/schema/RuntimeSnapshotSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

const readItemFn = ({ item, ...value }: RuntimeItemSchema.Type) => ({
	...value,
	itemUid: item.uid,
});

/** Projects canonical runtime data without truncation; an item focus follows its live ownership tree. */
export const readRuntimeSnapshotFn = (
	runtime: RuntimeSchema.Type,
	itemId?: string,
): RuntimeSnapshotSchema.Type | undefined => {
	if (itemId === undefined)
		return {
			...fromRuntimeFn({
				runtime,
			}),
			items: runtime.items.map(readItemFn),
		};
	const item = runtime.items.find((entry) => entry.id === itemId);
	if (item === undefined) return undefined;

	const rootItemIds = new Set([
		itemId,
	]);
	while (true) {
		const inventorySpaces = new Set(
			runtime.items
				.filter((entry) => rootItemIds.has(entry.id))
				.flatMap((entry) => Object.values(entry.inventories ?? {})),
		);
		let added = false;
		for (const entry of runtime.items) {
			const origin = entry.location;
			if (!inventorySpaces.has(origin.space) || rootItemIds.has(entry.id)) continue;
			rootItemIds.add(entry.id);
			added = true;
		}
		if (!added) break;
	}

	const snapshot = {
		selectedItem: item,
		inventoryRootItems: runtime.items.filter(
			(entry) => entry.id !== itemId && rootItemIds.has(entry.id),
		),
		jobs: runtime.jobs.filter((job) => rootItemIds.has(job.ownerItemId)),
		queuedJobs: runtime.jobQueue.filter((job) => rootItemIds.has(job.ownerItemId)),
		ownedInventorySpaces: runtime.items
			.filter((entry) => rootItemIds.has(entry.id))
			.flatMap((entry) =>
				Object.entries(entry.inventories ?? {}).map(([spaceUid, space]) => ({
					ownerItemId: entry.id,
					spaceUid,
					space,
					activeSpaceUid: runtime.spaceUidByInstance[space] ?? null,
				})),
			),
		defaultProductionByOwnerItemId: Object.fromEntries(
			Object.entries(runtime.defaultProductionByOwnerItemId).filter(([ownerItemId]) =>
				rootItemIds.has(ownerItemId),
			),
		),
	};
	return {
		...snapshot,
		selectedItem: readItemFn(snapshot.selectedItem),
		inventoryRootItems: snapshot.inventoryRootItems.map(readItemFn),
	};
};

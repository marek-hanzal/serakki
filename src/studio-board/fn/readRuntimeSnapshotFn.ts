import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSnapshotSchema } from "~/studio-board/schema/RuntimeSnapshotSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readRuntimeOwnershipClosureFn } from "~/game-runtime/fn/readRuntimeOwnershipClosureFn";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";
import { isMatching, match, P } from "ts-pattern";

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
	let closure = readRuntimeOwnershipClosureFn({
		rootItemIds,
		items: runtime.items,
		jobs: runtime.jobs,
	});
	while (true) {
		const inventorySpaces = new Set(
			runtime.items
				.filter((entry) => closure.ownerItemIds.has(entry.id))
				.flatMap((entry) => Object.values(entry.inventories ?? {})),
		);
		let added = false;
		for (const entry of runtime.items) {
			const origin = readPhysicalRootOriginFn(entry.location);
			if (
				origin === undefined ||
				!inventorySpaces.has(origin.space) ||
				rootItemIds.has(entry.id)
			)
				continue;
			rootItemIds.add(entry.id);
			added = true;
		}
		if (!added) break;
		closure = readRuntimeOwnershipClosureFn({
			rootItemIds,
			items: runtime.items,
			jobs: runtime.jobs,
		});
	}

	const containingJobId = match(item.location)
		.with(
			{
				scope: P.union("job", "reserved"),
			},
			({ jobId }) => jobId,
		)
		.otherwise(() => undefined);
	const containingInputOwnerId = isMatching(
		{
			scope: "input",
		},
		item.location,
	)
		? item.location.ownerItemId
		: undefined;
	const snapshot = {
		selectedItem: item,
		containingInputOwner:
			containingInputOwnerId !== undefined
				? (runtime.items.find((entry) => entry.id === containingInputOwnerId) ?? null)
				: null,
		containingJob:
			containingJobId === undefined
				? null
				: (runtime.jobs.find((job) => job.id === containingJobId) ?? null),
		inventoryRootItems: runtime.items.filter(
			(entry) => entry.id !== itemId && rootItemIds.has(entry.id),
		),
		inputItems: runtime.items.filter((entry) => closure.inputItemIds.has(entry.id)),
		jobs: runtime.jobs.filter((job) => closure.jobIds.has(job.id)),
		jobItems: runtime.items.filter((entry) => closure.jobItemIds.has(entry.id)),
		queuedJobs: runtime.jobQueue.filter((job) => closure.ownerItemIds.has(job.ownerItemId)),
		inboundDeliveries: runtime.items.filter(
			(entry) =>
				isMatching(
					{
						location: {
							scope: "delivery",
							phase: "outbound",
						},
					},
					entry,
				) &&
				closure.ownerItemIds.has(entry.location.target.ownerItemId) &&
				!closure.ownerItemIds.has(entry.id),
		),
		ownedInventorySpaces: runtime.items
			.filter((entry) => closure.ownerItemIds.has(entry.id))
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
				closure.ownerItemIds.has(ownerItemId),
			),
		),
	};
	return {
		...snapshot,
		selectedItem: readItemFn(snapshot.selectedItem),
		containingInputOwner:
			snapshot.containingInputOwner === null
				? null
				: readItemFn(snapshot.containingInputOwner),
		inventoryRootItems: snapshot.inventoryRootItems.map(readItemFn),
		inputItems: snapshot.inputItems.map(readItemFn),
		jobItems: snapshot.jobItems.map(readItemFn),
		inboundDeliveries: snapshot.inboundDeliveries.map(readItemFn),
	};
};

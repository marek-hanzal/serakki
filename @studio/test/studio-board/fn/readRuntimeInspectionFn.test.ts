import { expect, it } from "vitest";
import { readRuntimeInspectionFn } from "~studio/studio-board/fn/readRuntimeInspectionFn";
import { RuntimeSnapshotSchema } from "~/engine-worker/schema/RuntimeSnapshotSchema";

it("keeps nonempty counters and paid Jobs bound to the exact selected item rather than its inventory ownership closure", () => {
	const ownerId = 1,
		ownerRevision = 2,
		childId = 3,
		childRevision = 4,
		homeId = 5,
		bagId = 6;
	const snapshot = RuntimeSnapshotSchema.options[1].parse({
		selectedItem: {
			id: ownerId,
			itemUid: 101,
			revision: ownerRevision,
			location: {
				space: homeId,
				position: {
					x: 2,
					y: 3,
				},
			},
			counters: {
				701: {
					value: 4,
					min: 0,
					max: 10,
				},
			},
			schedule: {
				901: {
					remainingMs: 100,
				},
			},
		},
		inventoryRootItems: [
			{
				id: childId,
				itemUid: 101,
				revision: childRevision,
				location: {
					space: bagId,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		],
		jobs: [
			ownerId,
			childId,
		].map((ownerItemId, index) => ({
			id: 7 + index,
			ownerItemId,
			productionUid: 801,
			durationMs: 1000,
			remainingMs: 400,
		})),
		ownedInventorySpaces: [
			{
				ownerItemId: ownerId,
				spaceUid: 301,
				space: bagId,
				activeSpaceUid: 301,
			},
		],
	});
	const result = readRuntimeInspectionFn(snapshot, [
		"counters",
		"jobs",
		"position",
	]);
	expect(result).toEqual({
		item: {
			id: ownerId,
			itemUid: 101,
			revision: ownerRevision,
		},
		counters: {
			701: {
				value: 4,
				min: 0,
				max: 10,
			},
		},
		position: {
			space: homeId,
			position: {
				x: 2,
				y: 3,
			},
		},
		jobs: [
			snapshot.jobs[0],
		],
	});
});

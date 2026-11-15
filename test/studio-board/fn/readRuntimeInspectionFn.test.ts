import { Effect } from "effect";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import { expect, it } from "vitest";
import { readRuntimeInspectionFn } from "~/studio-board/fn/readRuntimeInspectionFn";
import { RuntimeSnapshotSchema } from "~/studio-board/schema/RuntimeSnapshotSchema";
import { formatRuntimeInspectionFn } from "~/studio-board/fn/formatRuntimeInspectionFn";

it("keeps nonempty counters and paid Jobs bound to the exact selected item rather than its inventory ownership closure", () => {
	const allocator = Effect.runSync(makeRuntimeIdAllocatorFx());
	const ownerId = Effect.runSync(allocator.issue),
		ownerRevision = Effect.runSync(allocator.issue),
		childId = Effect.runSync(allocator.issue),
		childRevision = Effect.runSync(allocator.issue),
		homeId = Effect.runSync(allocator.issue),
		bagId = Effect.runSync(allocator.issue);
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
		].map((ownerItemId) => ({
			id: Effect.runSync(allocator.issue),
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
	const text = formatRuntimeInspectionFn(result);
	expect(text).toContain("701: 4");
	expect(text).toContain("400 ms / 1000 ms");
	const childJob = snapshot.jobs.find(({ ownerItemId }) => ownerItemId === childId);
	if (childJob === undefined) throw new Error("Missing descendant Job witness.");
	expect(text).not.toContain(`- ${childJob.id}:`);
	expect(text).not.toContain("901");
	expect(text).not.toMatch(/inventory/iu);
});

import { expect, it } from "vitest";
import { readRuntimeInspectionFn } from "~/studio-board/fn/readRuntimeInspectionFn";
import { RuntimeSnapshotSchema } from "~/studio-board/schema/RuntimeSnapshotSchema";
import { formatRuntimeInspectionFn } from "~/studio-board/fn/formatRuntimeInspectionFn";

it("keeps nonempty counters and paid Jobs bound to the exact selected item rather than its inventory ownership closure", () => {
	const snapshot = RuntimeSnapshotSchema.options[1].parse({
		selectedItem: {
			id: "owner",
			itemUid: "forge",
			revision: "revision",
			location: {
				space: "home",
				position: {
					x: 2,
					y: 3,
				},
			},
			counters: {
				energy: {
					value: 4,
					min: 0,
					max: 10,
				},
			},
			inventories: {
				bag: "bag-instance",
			},
			schedule: {
				pulse: {
					remainingMs: 100,
					pulseSequence: 9,
				},
			},
		},
		inventoryRootItems: [
			{
				id: "child",
				itemUid: "forge",
				revision: "child-revision",
				location: {
					space: "bag-instance",
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		],
		jobs: [
			"owner",
			"child",
		].map((ownerItemId) => ({
			id: `job:${ownerItemId}`,
			ownerItemId,
			productionUid: "smelt",
			durationMs: 1000,
			remainingMs: 400,
		})),
		ownedInventorySpaces: [
			{
				ownerItemId: "owner",
				spaceUid: "bag",
				space: "bag-instance",
				activeSpaceUid: "bag",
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
			id: "owner",
			itemUid: "forge",
			revision: "revision",
		},
		counters: {
			energy: {
				value: 4,
				min: 0,
				max: 10,
			},
		},
		position: {
			space: "home",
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
	expect(text).toContain("energy: 4");
	expect(text).toContain("400 ms / 1000 ms");
	expect(text).not.toMatch(/child|pulse|inventory/iu);
});

import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { InventoryIssueSchema } from "~/space/schema/InventoryIssueSchema";
import { readInventoryCycleItemsFn } from "~/space/fn/readInventoryCycleItemsFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

/** Every exact instance is initialized from a valid definition and has one truthful owner. */
export const checkInventoriesFn = ({
	runtime,
	config,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly config: GameConfig;
}): readonly InventoryIssueSchema.Type[] => {
	const definitions = new Set(config.spaces?.map(({ uid }) => uid) ?? []);
	const globals = new Set(
		[
			...definitions,
		].map((spaceUid) =>
			readSpaceInstanceIdFn({
				spaceUid,
			}),
		),
	);
	const owners = new Set<string>();
	const inventoryOwners: RuntimeItemSchema.Type[] = [];
	const directlyContained = new Set<RuntimeItemSchema.Type>();
	const issues: InventoryIssueSchema.Type[] = [];
	const addIssueFn = (
		space: string,
		path: InventoryIssueSchema.Type["path"],
		reason: InventoryIssueSchema.Type["reason"],
		itemId?: string,
	) => {
		issues.push({
			type: "space:inventory",
			space,
			path,
			reason,
			...(itemId === undefined
				? {}
				: {
						itemId,
					}),
		});
	};
	for (const [index, item] of runtime.items.entries()) {
		if (item.inventories === undefined) continue;
		inventoryOwners.push(item);
		for (const [spaceUid, space] of Object.entries(item.inventories ?? {})) {
			const path = [
				"items",
				index,
				"inventories",
				spaceUid,
			];
			if (owners.has(space)) addIssueFn(space, path, "duplicate-owner", item.id);
			if (
				space !==
				readSpaceInstanceIdFn({
					spaceUid,
					ownerItemId: item.id,
				})
			)
				addIssueFn(space, path, "invalid-instance", item.id);
			if (!definitions.has(spaceUid)) addIssueFn(space, path, "missing-space", item.id);
			if (!Object.hasOwn(runtime.spaceUidByInstance, space))
				addIssueFn(space, path, "uninitialized-instance", item.id);
			if (item.location.space === space) {
				addIssueFn(
					space,
					[
						"items",
						index,
						"location",
						"space",
					],
					"self-contained",
					item.id,
				);
				directlyContained.add(item);
			}
			owners.add(space);
		}
	}
	for (const [space, spaceUid] of Object.entries(runtime.spaceUidByInstance)) {
		const path = [
			"spaceUidByInstance",
			space,
		];
		if (!definitions.has(spaceUid)) addIssueFn(space, path, "missing-space");
		if (!globals.has(space) && !owners.has(space)) addIssueFn(space, path, "missing-owner");
	}
	const checkReferenceFn = (
		space: string,
		path: InventoryIssueSchema.Type["path"],
		itemId?: string,
	) => {
		if (!Object.hasOwn(runtime.spaceUidByInstance, space))
			addIssueFn(space, path, "uninitialized-instance", itemId);
	};
	checkReferenceFn(runtime.currentSpace, [
		"currentSpace",
	]);
	if (runtime.previousSpace !== undefined)
		checkReferenceFn(runtime.previousSpace, [
			"previousSpace",
		]);
	const cycleItems = readInventoryCycleItemsFn({
		items: inventoryOwners,
	});
	for (const [index, item] of runtime.items.entries()) {
		const path = [
			"items",
			index,
			"location",
			"space",
		];
		checkReferenceFn(item.location.space, path, item.id);
		if (cycleItems.has(item) && !directlyContained.has(item))
			addIssueFn(item.location.space, path, "self-contained", item.id);
	}
	return issues;
};

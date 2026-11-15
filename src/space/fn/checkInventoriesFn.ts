import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { InventoryIssueSchema } from "~/space/schema/InventoryIssueSchema";
import { readInventoryCycleItemsFn } from "~/space/fn/readInventoryCycleItemsFn";

/** Space rows are the sole initialized-membership and ownership truth. */
export const checkInventoriesFn = ({
	runtime,
	config,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly config: GameConfig;
}): readonly InventoryIssueSchema.Type[] => {
	const definitions = new Set(config.spaces.map(({ uid }) => uid));
	const items = new Map(
		runtime.items.map((item) => [
			item.id,
			item,
		]),
	);
	const rows = new Map(
		runtime.spaces.map((row) => [
			row.id,
			row,
		]),
	);
	const pairs = new Map<number, Set<number>>();
	const ids = new Set<number>();
	const issues: InventoryIssueSchema.Type[] = [];
	const addIssueFn = (
		space: number,
		path: InventoryIssueSchema.Type["path"],
		reason: InventoryIssueSchema.Type["reason"],
		itemId?: number,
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
	for (const [index, row] of runtime.spaces.entries()) {
		const path = [
			"spaces",
			index,
		];
		if (ids.has(row.id)) addIssueFn(row.id, path, "invalid-instance");
		ids.add(row.id);
		const creating = pairs.get(row.ownerId) ?? new Set<number>();
		if (creating.has(row.creatingDef)) addIssueFn(row.id, path, "duplicate-owner");
		creating.add(row.creatingDef);
		pairs.set(row.ownerId, creating);
		if (!definitions.has(row.creatingDef) || !definitions.has(row.activeDef))
			addIssueFn(row.id, path, "missing-space");
		if (row.ownerId !== 0 && !items.has(row.ownerId))
			addIssueFn(row.id, path, "missing-owner", row.ownerId);
	}
	const checkReferenceFn = (
		space: number,
		path: InventoryIssueSchema.Type["path"],
		itemId?: number,
	) => {
		if (!rows.has(space)) addIssueFn(space, path, "uninitialized-instance", itemId);
	};
	const unstarted =
		runtime.currentSpace === 0 &&
		runtime.spaces.length === 0 &&
		runtime.items.length === 0 &&
		runtime.jobs.length === 0 &&
		runtime.previousSpace === undefined;
	if (!unstarted)
		checkReferenceFn(runtime.currentSpace, [
			"currentSpace",
		]);
	if (runtime.previousSpace !== undefined)
		checkReferenceFn(runtime.previousSpace, [
			"previousSpace",
		]);
	const cyclic = readInventoryCycleItemsFn({
		items: runtime.items,
		spaces: runtime.spaces,
	});
	for (const [index, item] of runtime.items.entries()) {
		const path = [
			"items",
			index,
			"location",
			"space",
		];
		checkReferenceFn(item.location.space, path, item.id);
		if (cyclic.has(item)) addIssueFn(item.location.space, path, "self-contained", item.id);
	}
	return issues;
};

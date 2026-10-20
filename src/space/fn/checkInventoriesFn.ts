import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { InventoryIssueSchema } from "~/space/schema/InventoryIssueSchema";
import { InventorySpaceMin } from "~/space/constant/InventorySpaceMin";
import { InventorySpaceMax } from "~/space/constant/InventorySpaceMax";
import { AuthoredSpaceMax } from "~/space/constant/AuthoredSpaceMax";
import { match, P } from "ts-pattern";

/** Every Inventory has one initialized owner; every live Space reference is world or owned Inventory. */
export const checkInventoriesFn = ({
	runtime,
	config,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly config: GameConfig;
}): readonly InventoryIssueSchema.Type[] => {
	const templateUids = new Set(config.templates?.map(({ uid }) => uid) ?? []);
	const owners = new Set<number>();
	const issues: InventoryIssueSchema.Type[] = [];
	for (const [index, item] of runtime.items.entries()) {
		for (const [creatingTemplateUid, space] of Object.entries(item.inventories ?? {})) {
			const activeTemplateUid = runtime.templateUidBySpace[space];
			const reason = match({
				owned: owners.has(space),
				outOfRange: space < InventorySpaceMin || space > InventorySpaceMax,
				templatesPresent:
					activeTemplateUid !== undefined &&
					templateUids.has(activeTemplateUid) &&
					templateUids.has(creatingTemplateUid),
			})
				.with(
					{
						owned: true,
					},
					() => "duplicate-owner" as const,
				)
				.with(
					{
						outOfRange: true,
					},
					() => "invalid-address" as const,
				)
				.with(
					{
						templatesPresent: false,
					},
					() => "missing-template" as const,
				)
				.otherwise(() => undefined);
			owners.add(space);
			if (reason !== undefined)
				issues.push({
					type: "space:inventory",
					itemId: item.id,
					space,
					path: [
						"items",
						index,
						"inventories",
						creatingTemplateUid,
					],
					reason,
				});
		}
	}
	const checkReferenceFn = (
		space: number,
		path: InventoryIssueSchema.Type["path"],
		itemId?: string,
	) => {
		if (space <= AuthoredSpaceMax) return;
		const reason = match({
			outOfRange: space < InventorySpaceMin || space > InventorySpaceMax,
			owned: owners.has(space),
		})
			.with(
				{
					outOfRange: true,
				},
				() => "invalid-address" as const,
			)
			.with(
				{
					owned: false,
				},
				() => "missing-owner" as const,
			)
			.otherwise(() => undefined);
		if (reason !== undefined)
			issues.push({
				type: "space:inventory",
				...(itemId === undefined
					? {}
					: {
							itemId,
						}),
				space,
				path,
				reason,
			});
	};
	checkReferenceFn(runtime.currentSpace, [
		"currentSpace",
	]);
	if (runtime.previousSpace !== undefined)
		checkReferenceFn(runtime.previousSpace, [
			"previousSpace",
		]);
	for (const space of Object.keys(runtime.templateUidBySpace))
		checkReferenceFn(Number(space), [
			"templateUidBySpace",
			space,
		]);
	for (const [index, item] of runtime.items.entries()) {
		match(item.location)
			.with(
				{
					scope: "board",
				},
				({ space }) =>
					checkReferenceFn(
						space,
						[
							"items",
							index,
							"location",
							"space",
						],
						item.id,
					),
			)
			.with(
				{
					scope: P.union("delivery", "terminal"),
				},
				({ origin }) =>
					checkReferenceFn(
						origin.space,
						[
							"items",
							index,
							"location",
							"origin",
							"space",
						],
						item.id,
					),
			)
			.with(
				{
					scope: P.union("input", "job", "reserved"),
				},
				() => undefined,
			)
			.exhaustive();
		if (item.location.scope === "delivery" && item.location.phase === "returning")
			checkReferenceFn(
				item.location.returnFrom.space,
				[
					"items",
					index,
					"location",
					"returnFrom",
					"space",
				],
				item.id,
			);
	}
	return issues;
};

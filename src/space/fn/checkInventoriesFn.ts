import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { InventoryIssueSchema } from "~/space/schema/InventoryIssueSchema";
import { InventorySpaceMin, InventorySpaceMax } from "~/space/schema/InventorySpaceSchema";
import { match } from "ts-pattern";

/** Saved bindings are exclusive, initialized, and separate from all authored numeric addresses. */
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
	for (const item of runtime.items) {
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
					reason,
				});
		}
	}
	return issues;
};

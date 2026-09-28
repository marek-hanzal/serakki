import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { InventoryIssueSchema } from "~/space/schema/InventoryIssueSchema";
import { readAuthoredSpaceIdsFn } from "~/space/fn/readAuthoredSpaceIdsFn";
import { match } from "ts-pattern";

/** Saved bindings are exclusive, initialized, and separate from all authored numeric addresses. */
export const checkInventoriesFn = ({
	runtime,
	config,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly config: GameConfigSchema.Type;
}): readonly InventoryIssueSchema.Type[] => {
	const reserved = readAuthoredSpaceIdsFn(config);
	const templateUids = new Set(config.templates?.map(({ uid }) => uid) ?? []);
	const owners = new Set<number>();
	const issues: InventoryIssueSchema.Type[] = [];
	for (const item of runtime.items) {
		for (const [creatingTemplateUid, space] of Object.entries(item.inventories ?? {})) {
			const activeTemplateUid = runtime.templateUidBySpace[space];
			const reason = match({
				owned: owners.has(space),
				reserved: reserved.has(space),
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
						reserved: true,
					},
					() => "authored-address" as const,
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

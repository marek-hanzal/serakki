import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { readTemplateReferenceIssuesFn } from "~/item-authoring/fn/readTemplateReferenceIssuesFn";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";

/** Validate edited items and references broken by template removal; unrelated drafts remain editable. */
export const assertTemplateReferencesFx = Effect.fn("assertEditorTemplateReferencesFx")(function* (
	config: GameConfig,
	previous: GameConfig,
	operation: "upsert-item" | "replace-config",
) {
	const removedTemplate =
		previous.templates?.some(
			({ uid }) => !config.templates?.some((template) => template.uid === uid),
		) ?? false;
	for (const [itemUid, item] of config.itemById) {
		const changed = !equalProjectValueFn(previous.itemById.get(itemUid), item);
		if (!changed && !removedTemplate) continue;
		for (const issue of readTemplateReferenceIssuesFn(item, config.templates)) {
			if (!changed && !previous.templates?.some(({ uid }) => uid === issue.templateUid))
				continue;
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `Item ${itemUid}, ${issue.path.join(".")}: template ${issue.templateUid} does not exist. Select an existing template.`,
				}),
			);
		}
	}
});

import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { readSpaceReferenceIssuesFn } from "~/item-authoring/fn/readSpaceReferenceIssuesFn";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";

/** Validate edited items and references broken by space removal; unrelated drafts remain editable. */
export const assertSpaceReferencesFx = Effect.fn("assertStudioSpaceReferencesFx")(function* (
	config: GameConfig,
	previous: GameConfig,
	operation: "upsert-item" | "replace-config",
) {
	const removedSpace =
		previous.spaces?.some(({ uid }) => !config.spaces?.some((space) => space.uid === uid)) ??
		false;
	for (const [itemUid, item] of config.itemById) {
		const changed = !equalProjectValueFn(previous.itemById.get(itemUid), item);
		if (!changed && !removedSpace) continue;
		for (const issue of readSpaceReferenceIssuesFn(item, config.spaces)) {
			if (!changed && !previous.spaces?.some(({ uid }) => uid === issue.spaceUid)) continue;
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `Item ${itemUid}, ${formatDiagnosticPathFn([
						"items",
						itemUid,
						...issue.path,
					])}: space ${issue.spaceUid} does not exist. Select an existing space.`,
				}),
			);
		}
	}
});

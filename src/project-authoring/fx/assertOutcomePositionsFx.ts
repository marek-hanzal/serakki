import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readItemOutcomePositionIssuesFn } from "~/game-config-validation/fn/readItemOutcomePositionIssuesFn";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

/** Admit edited Items and newly broken bounds, without blocking unrelated unfinished Items. */
export const assertOutcomePositionsFx = Effect.fn("assertOutcomePositionsFx")(function* (
	config: GameConfig,
	previous: GameConfig,
	operation: "upsert-item" | "replace-config",
) {
	const boardsChanged =
		!equalProjectValueFn(config.meta.board, previous.meta.board) ||
		!equalProjectValueFn(config.start.initialSpaceUids, previous.start.initialSpaceUids) ||
		!equalProjectValueFn(config.spaces, previous.spaces);
	for (const [itemUid, item] of config.itemById) {
		const previousItem = previous.itemById.get(itemUid);
		const changed = !equalProjectValueFn(previousItem, item);
		if (!changed && !boardsChanged) continue;
		const previousPaths = new Set(
			!changed && previousItem !== undefined
				? readItemOutcomePositionIssuesFn(previousItem, previous).map(({ path }) =>
						JSON.stringify(path),
					)
				: [],
		);
		for (const issue of readItemOutcomePositionIssuesFn(item, config)) {
			if (previousPaths.has(JSON.stringify(issue.path))) continue;
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `Item ${itemUid}, ${issue.path.join(".")}: ${issue.message} Project was not saved.`,
				}),
			);
		}
	}
});

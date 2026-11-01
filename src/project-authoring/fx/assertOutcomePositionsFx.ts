import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readLineOutcomePositionIssuesFn } from "~/game-config-validation/fn/readLineOutcomePositionIssuesFn";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

/** Admit edited owners and newly broken bounds, without blocking unrelated unfinished definitions. */
export const assertOutcomePositionsFx = Effect.fn("assertOutcomePositionsFx")(function* (
	config: GameConfig,
	previous: GameConfig,
	operation: "upsert-item" | "replace-config",
) {
	const boardsChanged =
		!equalProjectValueFn(config.meta.board, previous.meta.board) ||
		!equalProjectValueFn(config.start.initialSpaceUids, previous.start.initialSpaceUids) ||
		!equalProjectValueFn(config.spaces, previous.spaces);
	const owners = [
		...[
			...config.itemById,
		].map(([uid, item]) => ({
			label: `Item ${uid}`,
			value: item,
			previous: previous.itemById.get(uid),
		})),
		...config.spaces.map((space) => ({
			label: `Space ${space.uid}`,
			value: space,
			previous: previous.spaces.find(({ uid }) => uid === space.uid),
		})),
	];
	for (const owner of owners) {
		const item = owner.value;
		const previousItem = owner.previous;
		const changed = !equalProjectValueFn(previousItem, item);
		if (!changed && !boardsChanged) continue;
		const previousPaths = new Set(
			!changed && previousItem !== undefined
				? readLineOutcomePositionIssuesFn(previousItem.lines, previous).map(({ path }) =>
						JSON.stringify(path),
					)
				: [],
		);
		for (const issue of readLineOutcomePositionIssuesFn(item.lines, config)) {
			if (previousPaths.has(JSON.stringify(issue.path))) continue;
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `${owner.label}, ${issue.path.join(".")}: ${issue.message} Project was not saved.`,
				}),
			);
		}
	}
});

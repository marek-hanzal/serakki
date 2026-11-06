import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { readSpaceOutcomeEntriesFn } from "~/space/fn/readSpaceOutcomeEntriesFn";
import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readItemOutcomeEntriesFn } from "~/game-config-validation/fn/readItemOutcomeEntriesFn";
import { readOutcomePositionIssuesFn } from "~/game-config-validation/fn/readOutcomePositionIssuesFn";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

/** Admit edited owners and newly broken bounds, without blocking unrelated unfinished definitions. */
export const assertOutcomePositionsFx = Effect.fn("assertOutcomePositionsFx")(function* (
	config: GameConfig,
	previous: GameConfig,
	operation: "upsert-item" | "replace-config",
) {
	const boardsChanged =
		!equalProjectValueFn(config.start.initialSpaceUids, previous.start.initialSpaceUids) ||
		!equalProjectValueFn(config.spaces, previous.spaces);
	const owners = [
		...[
			...config.itemById,
		].map(([uid, item]) => {
			const previousItem = previous.itemById.get(uid);
			return {
				label: `Item ${uid}`,
				value: item,
				entries: readItemOutcomeEntriesFn({
					itemUid: uid,
					item,
				}).map(({ outcome, path }) => ({
					outcome,
					path: path.slice(2),
				})),
				previous: previousItem,
				previousEntries:
					previousItem === undefined
						? []
						: readItemOutcomeEntriesFn({
								itemUid: uid,
								item: previousItem,
							}).map(({ outcome, path }) => ({
								outcome,
								path: path.slice(2),
							})),
			};
		}),
		...config.spaces.map((space) => {
			const previousSpace = previous.spaces.find(({ uid }) => uid === space.uid);
			return {
				label: `Space ${space.uid}`,
				value: space,
				entries: readSpaceOutcomeEntriesFn(space),
				previous: previousSpace,
				previousEntries:
					previousSpace === undefined ? [] : readSpaceOutcomeEntriesFn(previousSpace),
			};
		}),
	];
	for (const owner of owners) {
		const item = owner.value;
		const previousItem = owner.previous;
		const changed = !equalProjectValueFn(previousItem, item);
		if (!changed && !boardsChanged) continue;
		const previousPaths = new Set(
			!changed && previousItem !== undefined
				? owner.previousEntries
						.flatMap((entry) =>
							readOutcomePositionIssuesFn({
								...entry,
								config: previous,
							}),
						)
						.map(({ path }) => JSON.stringify(path))
				: [],
		);
		for (const issue of owner.entries.flatMap((entry) =>
			readOutcomePositionIssuesFn({
				...entry,
				config,
			}),
		)) {
			if (previousPaths.has(JSON.stringify(issue.path))) continue;
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `${owner.label}, ${formatDiagnosticPathFn(issue.path)}: ${issue.message} Project was not saved.`,
				}),
			);
		}
	}
});

import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { readSpaceLineEntriesFn } from "~/space/fn/readSpaceLineEntriesFn";
import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readItemLineEntriesFn } from "~/game-config-validation/fn/readItemLineEntriesFn";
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
				entries: readItemLineEntriesFn({
					itemUid: uid,
					item,
				}).map(({ line, path }) => ({
					line,
					path: path.slice(2),
				})),
				previous: previousItem,
				previousEntries:
					previousItem === undefined
						? []
						: readItemLineEntriesFn({
								itemUid: uid,
								item: previousItem,
							}).map(({ line, path }) => ({
								line,
								path: path.slice(2),
							})),
			};
		}),
		...config.spaces.map((space) => {
			const previousSpace = previous.spaces.find(({ uid }) => uid === space.uid);
			return {
				label: `Space ${space.uid}`,
				value: space,
				entries: readSpaceLineEntriesFn(space),
				previous: previousSpace,
				previousEntries:
					previousSpace === undefined ? [] : readSpaceLineEntriesFn(previousSpace),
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
							readLineOutcomePositionIssuesFn({
								...entry,
								config: previous,
							}),
						)
						.map(({ path }) => JSON.stringify(path))
				: [],
		);
		for (const issue of owner.entries.flatMap((entry) =>
			readLineOutcomePositionIssuesFn({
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

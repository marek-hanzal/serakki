import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { readAuthoredSpaceReferencesFn } from "~/game-config-validation/fn/readAuthoredSpaceReferencesFn";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";

/** Edited Item/Space owners and removed targets are checked; unrelated drafts remain editable. */
export const assertSpaceReferencesFx = Effect.fn("assertStudioSpaceReferencesFx")(function* (
	config: GameConfig,
	previous: GameConfig,
	operation: "upsert-item" | "replace-config",
) {
	const spaceUids = new Set(config.spaces.map(({ uid }) => uid));
	const previousSpaces = new Map(
		previous.spaces.map((space) => [
			space.uid,
			space,
		]),
	);
	const removedSpace = previous.spaces.some(({ uid }) => !spaceUids.has(uid));
	const owners = [
		...Array.from(config.itemById, ([itemUid, item]) => ({
			owner: item,
			previousOwner: previous.itemById.get(itemUid),
			label: `Item ${itemUid}`,
			path: [
				"items",
				itemUid,
			],
		})),
		...config.spaces.map((space, index) => ({
			owner: space,
			previousOwner: previousSpaces.get(space.uid),
			label: `Space ${space.uid}`,
			path: [
				"spaces",
				index,
			],
		})),
	];
	for (const { owner, previousOwner, label, path } of owners) {
		const changed = !equalProjectValueFn(previousOwner, owner);
		if (!changed && !removedSpace) continue;
		for (const issue of readAuthoredSpaceReferencesFn(owner)) {
			if (spaceUids.has(issue.spaceUid)) continue;
			if (!changed && !previousSpaces.has(issue.spaceUid)) continue;
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `${label}, ${formatDiagnosticPathFn([
						...path,
						...issue.path,
					])}: space ${issue.spaceUid} does not exist. Select an existing space.`,
				}),
			);
		}
	}
});

import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { equalProjectValueFn } from "~studio/project-authoring/fn/equalProjectValueFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

/** Changed default selections, edited Items and playlist removals cannot publish dangling references. */
export const assertPlaylistReferencesFx = Effect.fn("assertPlaylistReferencesFx")(function* (
	config: GameConfig,
	previous: GameConfig,
	operation: "upsert-item" | "replace-config",
) {
	const changed = new Set(
		[
			...config.itemById,
		]
			.filter(([uid, item]) => !equalProjectValueFn(previous.itemById.get(uid), item))
			.map(([uid]) => uid),
	);
	const removed = new Set(
		Object.keys(previous.music?.playlists ?? {})
			.map(Number)
			.filter((uid) => !Object.hasOwn(config.music?.playlists ?? {}, uid)),
	);
	const defaultChanged = config.music?.defaultPlaylistUid !== previous.music?.defaultPlaylistUid;
	if (changed.size === 0 && removed.size === 0 && !defaultChanged) return;
	for (const issue of validateConfigReferencesFn({
		config,
		provenance: {
			itemSourceById: new Map(),
		},
	})) {
		if (issue.code !== "config:missing-reference" || issue.reference !== "playlist") continue;
		if (
			!removed.has(issue.referenceId) &&
			!(
				defaultChanged &&
				issue.path[0] === "music" &&
				issue.path[1] === "defaultPlaylistUid"
			) &&
			!(
				issue.path[0] === "items" &&
				typeof issue.path[1] === "string" &&
				changed.has(Number(issue.path[1]))
			)
		)
			continue;
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation,
				message: `${formatDiagnosticPathFn(issue.path)}: playlist ${issue.referenceId} does not exist. Select an existing playlist.`,
			}),
		);
	}
});

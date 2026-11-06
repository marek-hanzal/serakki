import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

/** Edited Items and playlist removals cannot publish dangling playlist commands. */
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
		Object.keys(previous.music?.playlists ?? {}).filter(
			(uid) => !Object.hasOwn(config.music?.playlists ?? {}, uid),
		),
	);
	if (changed.size === 0 && removed.size === 0) return;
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
				issue.path[0] === "items" &&
				typeof issue.path[1] === "string" &&
				changed.has(issue.path[1])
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

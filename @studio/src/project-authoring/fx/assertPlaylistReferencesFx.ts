import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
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
		const reference = match(issue)
			.with(
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					reference: DiagnosticRecordEntityEnumSchema.enum.Playlist,
				},
				({ path, referenceId }) => ({
					path,
					playlistUid: referenceId,
				}),
			)
			.otherwise(() => undefined);
		if (reference === undefined) continue;
		const introduced =
			removed.has(reference.playlistUid) ||
			match(reference.path)
				.with(
					[
						"music",
						"defaultPlaylistUid",
						...P.array(),
					],
					() => defaultChanged,
				)
				.with(
					[
						"items",
						P.string,
						...P.array(),
					],
					([, itemUid]) => changed.has(Number(itemUid)),
				)
				.otherwise(() => false);
		if (!introduced) continue;
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation,
				message: `${formatDiagnosticPathFn(reference.path)}: playlist ${reference.playlistUid} does not exist. Select an existing playlist.`,
			}),
		);
	}
});

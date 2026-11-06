import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";
import { match, P } from "ts-pattern";

import type { GameConfig } from "~/game-config/type/GameConfig";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";

/** Admit changed authored resource references against the inventory held by the repository write guard. */
export const assertProjectResourceReferencesFx = Effect.fn("assertProjectResourceReferencesFx")(
	function* (
		config: GameConfig,
		previous: ProjectPayloadSchema.Type,
		operation: "upsert-item" | "replace-config",
	) {
		const changedItemUids = new Set(
			Array.from(config.itemById)
				.filter(
					([uid, item]) => !equalProjectValueFn(previous.config.itemById.get(uid), item),
				)
				.map(([uid]) => uid),
		);
		const globalMusicChanged = !equalProjectValueFn(
			config.music?.playlist,
			previous.config.music?.playlist,
		);
		const previousPlaylists = new Map(Object.entries(previous.config.music?.playlists ?? {}));
		const changedPlaylistUids = new Set(
			Object.entries(config.music?.playlists ?? {})
				.filter(
					([uid, playlist]) =>
						!equalProjectValueFn(playlist.tracks, previousPlaylists.get(uid)?.tracks),
				)
				.map(([uid]) => uid),
		);
		const sfxChanged = !equalProjectValueFn(config.sfx, previous.config.sfx);
		const cursorsChanged = !equalProjectValueFn(config.cursors, previous.config.cursors);
		const previousMaterialByUid = new Map(
			previous.config.materials.map((material) => [
				material.uid,
				material,
			]),
		);
		const changedMaterialIndexes = new Set(
			config.materials.flatMap((material, index) =>
				equalProjectValueFn(material, previousMaterialByUid.get(material.uid))
					? []
					: [
							index,
						],
			),
		);
		const resourceByUid = new Map(
			previous.resources.map((resource) => [
				resource.uid,
				resource,
			]),
		);
		for (const usage of readGameResourceUsagesFn(config)) {
			if (usage.optional === true) continue;
			// Material Save owns its generated resource after admitting the authored input references.
			if (usage.resourceType === "material") continue;
			const changed = match(usage)
				.with(
					{
						owner: "item",
					},
					({ ownerId }) => changedItemUids.has(ownerId),
				)
				.with(
					{
						resourceType: "music",
						path: [
							P._,
							"playlist",
							...P.array(P._),
						],
					},
					() => globalMusicChanged,
				)
				.with(
					{
						resourceType: "music",
						path: [
							P._,
							P._,
							P.select(P.string),
							...P.array(P._),
						],
					},
					(playlistUid) => changedPlaylistUids.has(playlistUid),
				)
				.with(
					{
						resourceType: "sfx",
					},
					() => sfxChanged,
				)
				.with(
					{
						path: [
							"cursors",
							...P.array(P._),
						],
					},
					() => cursorsChanged,
				)
				.with(
					{
						path: [
							"materials",
							P.select(P.number),
							...P.array(P._),
						],
					},
					(index) => changedMaterialIndexes.has(index),
				)
				.otherwise(() => false);
			if (!changed) continue;
			const resource = resourceByUid.get(usage.resourceUid);
			if (resource?.type === usage.resourceType) continue;
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `${formatDiagnosticPathFn(usage.path)}: resource ${usage.resourceUid} must be ${usage.resourceType}, ${resource === undefined ? "but does not exist in the project" : `but its type is ${resource.type}`}. Project was not saved.`,
				}),
			);
		}
	},
);

import type { z } from "zod";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import { readGameResourceUsagesFn } from "~studio/game-config-resource/fn/readGameResourceUsagesFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

const removeMusicResourceFn = (
	music: z.infer<typeof MusicSchema>,
	resourceUids: ReadonlySet<number>,
): z.infer<typeof MusicSchema> => ({
	...music,
	playlists: Object.fromEntries(
		Object.entries(music.playlists).map(([uid, playlist]) => [
			uid,
			{
				...playlist,
				tracks: playlist.tracks.filter((uid) => !resourceUids.has(uid)),
			},
		]),
	),
});

/** Remove supported audio assignments, then reject remaining resource references before publication. */
export const prepareProjectResourcesDeletionFx = Effect.fn("prepareProjectResourcesDeletionFx")(
	function* (project: ProjectPayloadSchema.Type, resourceUids: ReadonlySet<number>) {
		if (resourceUids.size === 0)
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation: "delete-resource",
					message: "Select at least one resource.",
				}),
			);
		const byUid = new Map(
			project.resources.map((resource) => [
				resource.uid,
				resource,
			]),
		);
		const types = new Set<string>();
		for (const resourceUid of resourceUids) {
			const resource = byUid.get(resourceUid);
			if (resource === undefined)
				return yield* Effect.fail(
					new ProjectRepositoryError({
						operation: "delete-resource",
						message: `Resource ${resourceUid} does not exist.`,
					}),
				);
			if (resource.type === "material")
				return yield* Effect.fail(
					new ProjectRepositoryError({
						operation: "delete-resource",
						message: "Prepared resources are deleted with their Material.",
					}),
				);
			types.add(resource.type);
		}
		const withoutMusicReference =
			types.has("music") && project.config.music !== undefined
				? prepareGameConfigFn(
						GameConfigSchema.parse({
							...serializeGameConfigFn(project.config),
							music: removeMusicResourceFn(project.config.music, resourceUids),
						}),
					)
				: project.config;
		const config =
			types.has("sfx") && withoutMusicReference.sfx !== undefined
				? prepareGameConfigFn(
						GameConfigSchema.parse({
							...serializeGameConfigFn(withoutMusicReference),
							sfx: {
								...withoutMusicReference.sfx,
								events: Object.fromEntries(
									Object.entries(withoutMusicReference.sfx.events).filter(
										([, uid]) => !resourceUids.has(uid),
									),
								),
							},
						}),
					)
				: withoutMusicReference;
		const blockers = readGameResourceUsagesFn(config).filter((usage) =>
			resourceUids.has(usage.resourceUid),
		);
		if (blockers.length > 0)
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation: "delete-resource",
					message: `Selected resource is still referenced in ${blockers.length} ${blockers.length === 1 ? "place" : "places"}.`,
					resourceUsagePaths: blockers.map(({ path }) => path),
				}),
			);
		return {
			config,
			resources: project.resources.filter(({ uid }) => !resourceUids.has(uid)),
			resourceDeletes: resourceUids,
		};
	},
);

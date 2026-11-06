import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

const removeMusicResourceFn = (music: MusicSchema.Type, resourceUid: string): MusicSchema.Type => ({
	...music,
	playlist: music.playlist.filter((uid) => uid !== resourceUid),
	...(music.playlists === undefined
		? {}
		: {
				playlists: Object.fromEntries(
					Object.entries(music.playlists).map(([uid, playlist]) => [
						uid,
						{
							...playlist,
							tracks: playlist.tracks.filter((uid) => uid !== resourceUid),
						},
					]),
				),
			}),
});

/** Remove supported audio assignments, then reject remaining resource references before publication. */
export const prepareProjectResourceDeletionFx = Effect.fn("prepareProjectResourceDeletionFx")(
	function* (project: ProjectPayloadSchema.Type, resourceUid: string) {
		const resource = project.resources.find(({ uid }) => uid === resourceUid);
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
		const withoutMusicReference =
			resource.type === "music"
				? prepareGameConfigFn(
						GameConfigSchema.parse({
							...serializeGameConfigFn(project.config),
							items: Object.fromEntries(
								Array.from(project.config.itemById.entries()).map(([uid, item]) => {
									if (item.music !== resourceUid)
										return [
											uid,
											item,
										];
									const { music: _music, ...withoutMusic } = item;
									return [
										uid,
										withoutMusic,
									];
								}),
							),
							...(project.config.music === undefined
								? {}
								: {
										music: removeMusicResourceFn(
											project.config.music,
											resourceUid,
										),
									}),
						}),
					)
				: project.config;
		const config =
			resource.type === "sfx" && withoutMusicReference.sfx !== undefined
				? prepareGameConfigFn(
						GameConfigSchema.parse({
							...serializeGameConfigFn(withoutMusicReference),
							sfx: {
								...withoutMusicReference.sfx,
								events: Object.fromEntries(
									Object.entries(withoutMusicReference.sfx.events).filter(
										([, uid]) => uid !== resourceUid,
									),
								),
							},
						}),
					)
				: withoutMusicReference;
		const blockers = readGameResourceUsagesFn(config).filter(
			(usage) => usage.resourceUid === resourceUid,
		);
		if (blockers.length > 0)
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation: "delete-resource",
					message: `Resource ${resourceUid} is still referenced in ${blockers.length} ${blockers.length === 1 ? "place" : "places"}.`,
					resourceUsagePaths: blockers.map(({ path }) => path),
				}),
			);
		return {
			config,
			resources: project.resources.filter(({ uid }) => uid !== resourceUid),
			resourceDelete: resourceUid,
		};
	},
);

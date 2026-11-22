import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { PlaylistDraftSchema } from "~studio/music-authoring/schema/PlaylistDraftSchema";

/**
 * Replaces one playlist over fresh Music config. Default-on-start is decided against the fresh
 * default: a selected replacement claims it and an unselected one releases it only while it names
 * this playlist. A deletion keeps the fresh default, so repository admission refuses removing the
 * default playlist like any other referenced one.
 */
export const replacePlaylistConfigFn = ({
	config,
	playlistUid,
	replacement,
}: {
	readonly config: GameConfigSchema.Type;
	readonly playlistUid: number;
	readonly replacement: PlaylistDraftSchema.Type | undefined;
}): GameConfigSchema.Type => {
	const playlists = Object.fromEntries(
		Object.entries(config.music?.playlists ?? {}).filter(
			([uid]) => Number(uid) !== playlistUid,
		),
	);
	const freshUid = config.music?.defaultPlaylistUid;
	const releasedUid = freshUid === playlistUid ? undefined : freshUid;
	const savedUid = replacement?.isDefault ? playlistUid : releasedUid;
	const defaultPlaylistUid = replacement === undefined ? freshUid : savedUid;
	return {
		...config,
		music: {
			...(defaultPlaylistUid === undefined
				? {}
				: {
						defaultPlaylistUid,
					}),
			playlists:
				replacement === undefined
					? playlists
					: {
							...playlists,
							[playlistUid]: {
								title: replacement.title,
								tracks: replacement.tracks,
							},
						},
		},
	};
};

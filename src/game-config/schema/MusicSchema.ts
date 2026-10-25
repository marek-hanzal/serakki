import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { MusicPlaylistSchema } from "~/game-config/schema/MusicPlaylistSchema";
import { MusicPlaylistTracksSchema } from "~/game-config/schema/MusicPlaylistTracksSchema";

/** Authored project Music behavior independent of the Music resource library. */
export const MusicSchema = z
	.object({
		playlist: MusicPlaylistTracksSchema.describe(
			"Unique Music resource IDs included in the global random playlist.",
		),
		playlists: z
			.record(IdSchema, MusicPlaylistSchema)
			.optional()
			.describe(
				"Named playlists keyed by immutable playlist UID, selected for background playback by Playlist outcomes.",
			),
	})
	.strict()
	.meta({
		id: "music.MusicSchema",
		description:
			"The global random Music pool and optional named playlists authored for one game.",
	});

export type MusicSchema = typeof MusicSchema;

export namespace MusicSchema {
	export type Type = z.infer<MusicSchema>;
}

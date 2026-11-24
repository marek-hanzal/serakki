import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { MusicPlaylistSchema } from "~/game-config/schema/MusicPlaylistSchema";

/** Authored project Music behavior independent of the Music resource library. */
export const MusicSchema = z
	.object({
		defaultPlaylistUid: IdSchema.optional().describe(
			"Playlist used for new games and launcher playback; omit it to start in silence, and Playlist outcomes can select music later.",
		),
		playlists: z
			.record(IdKeySchema, MusicPlaylistSchema)
			.describe(
				"Playlists keyed by immutable UID. Every playlist can be selected by a Playlist outcome, including without a default.",
			),
	})
	.strict()
	.meta({
		id: "music.MusicSchema",
		description: "One Music playlist collection and an optional default playlist reference.",
	});

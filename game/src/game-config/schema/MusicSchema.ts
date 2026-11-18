import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { MusicPlaylistSchema } from "~/game-config/schema/MusicPlaylistSchema";

/** Authored project Music behavior independent of the Music resource library. */
export const MusicSchema = z
	.object({
		defaultPlaylistUid: IdSchema.optional().describe(
			"Playlist selected for a new game and initial package playback. Omit it to start in silence.",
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

export type MusicSchema = typeof MusicSchema;

export namespace MusicSchema {
	export type Type = z.infer<MusicSchema>;
}

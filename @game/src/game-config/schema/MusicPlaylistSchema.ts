import { z } from "zod";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { MusicPlaylistTracksSchema } from "~/game-config/schema/MusicPlaylistTracksSchema";

/** One named authoring playlist; its containing record owns its immutable identity. */
export const MusicPlaylistSchema = z
	.object({
		title: TitleSchema,
		tracks: MusicPlaylistTracksSchema,
	})
	.strict()
	.meta({
		id: "music.MusicPlaylistSchema",
		description: "A named Music playlist. An empty track list plays silence.",
	});

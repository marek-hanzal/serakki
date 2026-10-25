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
		description: "A named Music playlist, independent of the global random pool.",
	});

export type MusicPlaylistSchema = typeof MusicPlaylistSchema;

export namespace MusicPlaylistSchema {
	export type Type = z.infer<MusicPlaylistSchema>;
}

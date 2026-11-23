import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";

/** One named authoring playlist; its containing record owns its immutable identity. */
export const MusicPlaylistSchema = z
	.object({
		title: TitleSchema,
		tracks: IdSchema.array()
			.refine((ids) => new Set(ids).size === ids.length, {
				message: "Music playlist resource IDs must be unique.",
			})
			.meta({
				description: "Unique Music resource IDs in authored selection order.",
				uniqueItems: true,
			}),
	})
	.strict()
	.meta({
		id: "music.MusicPlaylistSchema",
		description: "A named Music playlist. An empty track list plays silence.",
	});

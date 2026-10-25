import type { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Exact Music identities shared by the global pool and every named playlist. */
export const MusicPlaylistTracksSchema = IdSchema.array()
	.refine((ids) => new Set(ids).size === ids.length, {
		message: "Music playlist resource IDs must be unique.",
	})
	.meta({
		id: "music.MusicPlaylistTracksSchema",
		description: "Unique Music resource IDs in authored selection order.",
		uniqueItems: true,
	});

export type MusicPlaylistTracksSchema = typeof MusicPlaylistTracksSchema;

export namespace MusicPlaylistTracksSchema {
	export type Type = z.infer<MusicPlaylistTracksSchema>;
}

import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RuntimeCheckIssueEnumSchema } from "./RuntimeCheckIssueEnumSchema";

export const CurrentPlaylistMissingIssueSchema = z
	.object({
		type: RuntimeCheckIssueEnumSchema.extract([
			"CurrentPlaylistMissing",
		]),
		playlistUid: IdSchema,
	})
	.strict()
	.meta({
		id: "CurrentPlaylistMissingIssueSchema",
		description: "The active background playlist is absent from the loaded Game configuration.",
	});

export type CurrentPlaylistMissingIssueSchema = typeof CurrentPlaylistMissingIssueSchema;

export namespace CurrentPlaylistMissingIssueSchema {
	export type Type = z.infer<CurrentPlaylistMissingIssueSchema>;
}

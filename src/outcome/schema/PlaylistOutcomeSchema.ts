import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeEnumSchema } from "./OutcomeEnumSchema";

export const PlaylistOutcomeSchema = z
	.object({
		available: IdSchema.optional(),
		type: OutcomeEnumSchema.extract([
			"Playlist",
		]),
		playlistUid: IdSchema.optional().describe(
			"UID of the named background playlist for the whole game. Omit it to select the global playlist.",
		),
	})
	.strict()
	.meta({
		id: "PlaylistOutcomeSchema",
		description: "Changes the Game's persistent background playlist when this outcome settles.",
	});

export type PlaylistOutcomeSchema = typeof PlaylistOutcomeSchema;

export namespace PlaylistOutcomeSchema {
	export type Type = z.infer<PlaylistOutcomeSchema>;
}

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
			"The named playlist selected for the whole Game; omission restores the global Music playlist.",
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

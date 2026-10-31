import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeEnumSchema } from "./OutcomeEnumSchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

export const PlaylistOutcomeSchema = z
	.object({
		type: OutcomeEnumSchema.extract([
			"Playlist",
		]),
		playlistUid: IdSchema.optional().describe(
			"The named playlist selected for the whole Game; omission restores the global Music playlist.",
		),
		...OutcomeConditionsSchema.shape,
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

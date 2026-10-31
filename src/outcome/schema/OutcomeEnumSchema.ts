import { z } from "zod";

export const OutcomeEnumSchema = z
	.enum({
		Item: "item",
		Move: "move",
		Space: "space",
		SpaceReset: "space-reset",
		Playlist: "playlist",
		Stack: "stack",
		Restore: "restore",
		Remove: "remove",
	})
	.meta({
		id: "OutcomeEnumSchema",
		description: "The kind of result emitted by a roll.",
	});
export type OutcomeEnumSchema = typeof OutcomeEnumSchema;
export namespace OutcomeEnumSchema {
	export type Type = z.infer<OutcomeEnumSchema>;
}

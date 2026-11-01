import { z } from "zod";

export const OutcomeEnumSchema = z
	.enum({
		Item: "item",
		Counter: "counter",
		Order: "order",
		Move: "move",
		Space: "space",
		SpaceReset: "space-reset",
		Playlist: "playlist",
		Atmosphere: "atmosphere",
		Time: "time",
		Stack: "stack",
		Restore: "restore",
		Remove: "remove",
		Replace: "replace",
	})
	.meta({
		id: "OutcomeEnumSchema",
		description: "The kind of result emitted by a roll.",
	});
export type OutcomeEnumSchema = typeof OutcomeEnumSchema;
export namespace OutcomeEnumSchema {
	export type Type = z.infer<OutcomeEnumSchema>;
}

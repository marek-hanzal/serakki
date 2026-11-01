import { z } from "zod";

/** A case-sensitive project group key and its readable label, derived from Item memberships. */
export const GroupNameSchema = z.string().trim().min(1).max(80).meta({
	id: "GroupNameSchema",
	description:
		"An exact case-sensitive group name, trimmed and 1–80 characters long. Groups exist through Item definition memberships, without a separate catalogue or runtime state.",
});

export type GroupNameSchema = typeof GroupNameSchema;
export namespace GroupNameSchema {
	export type Type = z.infer<GroupNameSchema>;
}

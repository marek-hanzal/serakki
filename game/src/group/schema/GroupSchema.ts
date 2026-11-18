import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";

/** Project-wide Group identity and name; Item definitions alone own memberships. */
export const GroupSchema = z
	.strictObject({
		uid: IdSchema.describe("Stable project-wide Group identity."),
		title: TitleSchema.max(80).describe("The Group name; references use UID."),
	})
	.meta({
		id: "GroupSchema",
	});
export type GroupSchema = typeof GroupSchema;
export namespace GroupSchema {
	export type Type = z.infer<GroupSchema>;
}

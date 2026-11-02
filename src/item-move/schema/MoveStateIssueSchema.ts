import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { MoveDestinationSchema } from "~/item-move/schema/MoveDestinationSchema";

/** A saved destination must still reference an authored Item or Group. */
export const MoveStateIssueSchema = z
	.strictObject({
		type: z.literal("item:move"),
		itemId: IdSchema,
		destination: MoveDestinationSchema,
		reason: z.enum([
			"missing-item",
			"missing-group",
		]),
	})
	.meta({
		id: "MoveStateIssueSchema",
	});
export type MoveStateIssueSchema = typeof MoveStateIssueSchema;
export namespace MoveStateIssueSchema {
	export type Type = z.infer<MoveStateIssueSchema>;
}

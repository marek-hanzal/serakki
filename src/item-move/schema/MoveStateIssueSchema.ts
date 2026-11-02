import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** A persisted automatic choice must still name a profile on its exact Item definition. */
export const MoveStateIssueSchema = z
	.strictObject({
		type: z.literal("item:move"),
		itemId: IdSchema,
		moveUid: IdSchema,
		reason: z.literal("missing-profile"),
	})
	.meta({
		id: "MoveStateIssueSchema",
	});
export type MoveStateIssueSchema = typeof MoveStateIssueSchema;
export namespace MoveStateIssueSchema {
	export type Type = z.infer<MoveStateIssueSchema>;
}

import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const ReactionStateIssueSchema = z
	.object({
		type: z.literal("item:reaction"),
		itemId: IdSchema,
		reactionUid: IdSchema,
		reason: z.enum([
			"missing",
			"unexpected",
			"invalid",
		]),
	})
	.strict()
	.meta({
		id: "ReactionStateIssueSchema",
	});

export type ReactionStateIssueSchema = typeof ReactionStateIssueSchema;
export namespace ReactionStateIssueSchema {
	export type Type = z.infer<ReactionStateIssueSchema>;
}

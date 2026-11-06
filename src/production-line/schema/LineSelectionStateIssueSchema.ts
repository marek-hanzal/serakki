import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Persisted choices must still belong to one configured owner-local pool. */
export const LineSelectionStateIssueSchema = z
	.strictObject({
		type: z.literal("line:selection-lock"),
		owner: z.discriminatedUnion("type", [
			z.strictObject({
				type: z.literal("item"),
				itemId: IdSchema,
			}),
			z.strictObject({
				type: z.literal("space"),
				space: IdSchema,
			}),
		]),
		poolUid: IdSchema,
		lineUid: IdSchema,
		unlockConditionUid: IdSchema.optional(),
		reason: z.enum([
			"missing-pool",
			"missing-line",
			"missing-condition",
		]),
	})
	.meta({
		id: "LineSelectionStateIssueSchema",
	});
export type LineSelectionStateIssueSchema = typeof LineSelectionStateIssueSchema;
export namespace LineSelectionStateIssueSchema {
	export type Type = z.infer<LineSelectionStateIssueSchema>;
}

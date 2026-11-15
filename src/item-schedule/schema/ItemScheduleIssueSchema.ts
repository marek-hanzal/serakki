import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";

/** Scheduling state must match its authored capability and exact runtime identity. */
export const ItemScheduleIssueSchema = z
	.object({
		type: RuntimeCheckIssueEnumSchema.extract([
			"ItemSchedule",
		]),
		itemId: RuntimeIdSchema,
		reason: z.enum([
			"unexpected-state",
			"missing-state",
			"invalid-phase",
			"invalid-line",
			"invalid-location",
		]),
	})
	.strict()
	.meta({
		id: "ItemScheduleIssueSchema",
	});
export type ItemScheduleIssueSchema = typeof ItemScheduleIssueSchema;
export namespace ItemScheduleIssueSchema {
	export type Type = z.infer<ItemScheduleIssueSchema>;
}

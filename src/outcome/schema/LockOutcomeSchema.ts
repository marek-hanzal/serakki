import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeConditionsSchema } from "~/outcome/schema/OutcomeConditionsSchema";

/** The current weighted pool keeps this Line until its owner's Condition passes. */
export const LockOutcomeSchema = z
	.strictObject({
		type: z.literal("lock"),
		unlock: IdSchema.describe(
			"Owner-local Condition checked before the pool's next Line selection. A passing Condition releases the lock; if already true, this Outcome stores no lock.",
		),
		...OutcomeConditionsSchema.shape,
	})
	.meta({
		id: "LockOutcomeSchema",
		description:
			"Lock only the current weighted Line pool. Other pools remain independent. Outcomes and chance resolve anew on every ordinary attempt; Production has no selection pool.",
	});
export type LockOutcomeSchema = typeof LockOutcomeSchema;
export namespace LockOutcomeSchema {
	export type Type = z.infer<LockOutcomeSchema>;
}

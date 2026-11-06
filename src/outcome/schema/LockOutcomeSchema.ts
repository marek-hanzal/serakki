import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** The current weighted pool keeps this Line until its owner's Condition passes. */
export const LockOutcomeSchema = z
	.strictObject({
		type: z.literal("lock"),
		available: IdSchema.optional(),
		unlock: IdSchema.optional().describe(
			"Optional owner-local Condition; omission keeps the Lock permanently. Checked before the pool's next Line selection. A passing Condition releases the lock; if already true, this Outcome stores no lock.",
		),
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

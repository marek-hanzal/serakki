import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

/** Advance one actual Self-local profile by one neighboring step or ordinary contact. */
export const MoveOutcomeSchema = z
	.object({
		type: z.literal("move"),
		moveUid: IdSchema.optional().describe(
			"Exact Move UID on actual Self, used only for this invocation. Omission uses or selects Self's automatic profile.",
		),
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "MoveOutcomeSchema",
		description:
			"Advance actual Self by at most one legal neighboring step or ordinary Apply/Receive contact. Explicit selection does not replace the automatic lock. A live blocked Move blocks its owning attempt; retired Self is a no-op.",
	});
export type MoveOutcomeSchema = typeof MoveOutcomeSchema;
export namespace MoveOutcomeSchema {
	export type Type = z.infer<MoveOutcomeSchema>;
}

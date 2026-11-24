import { OutcomeAvailableSchema } from "~/outcome/schema/OutcomeAvailableSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ExactItemTargetSchema } from "~/item-query/schema/ExactItemTargetSchema";

export const OrderOutcomeSchema = z
	.object({
		type: z.literal("order"),
		available: OutcomeAvailableSchema,
		target: ExactItemTargetSchema.describe(
			"Self is the exact runtime subject, including the Dragged or Target Item of an Apply/Receive branch; a selected Item is searched from the action's physical origin.",
		),
		productionUid: IdSchema,
	})
	.strict()
	.meta({
		id: "OrderOutcomeSchema",
		description:
			"Immediately start one exact Production Line on an idle Item with complete inputs, Available and Run while. Acceptance creates paid work; completion, including zero duration, waits for an eligible Tick. Self uses the captured execution subject while it exists. Query tries Board Items of the selected definition within reach, nearest first. A successful start pays inputs atomically and creates paid work; refusal retains no intent. If no candidate can start, the owning attempt is blocked.",
	});

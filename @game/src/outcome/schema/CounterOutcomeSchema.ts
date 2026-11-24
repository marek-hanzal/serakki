import { OutcomeAvailableSchema } from "~/outcome/schema/OutcomeAvailableSchema";
import { z } from "zod";
import { CounterNumberSchema } from "~/counter/schema/CounterNumberSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const CounterOutcomeSchema = z
	.object({
		type: z.literal("counter"),
		available: OutcomeAvailableSchema,
		counterUid: IdSchema.describe(
			"Counter changed on this action's Self; in Apply/Receive, Self is the participant running the branch.",
		),
		delta: CounterNumberSchema.describe(
			"Whole amount added to the Counter, negative to subtract; a present Counter clips to its own bounds and a missing one does nothing.",
		),
	})
	.strict()
	.meta({
		id: "CounterOutcomeSchema",
		description:
			"Apply a signed Counter change on exact Self, including the participant of an Apply/Receive branch. Group/Any interactions retain their exact participant. Missing Counter is a successful no-op; existing values saturate against their instance-owned bounds in authored order. It does not require sufficient stock or remove an Item at zero.",
	});

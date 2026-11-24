import { OutcomeAvailableSchema } from "~/outcome/schema/OutcomeAvailableSchema";
import { z } from "zod";

/** Removes exact Self without selecting another Item or running ending actions. */
export const RemoveOutcomeSchema = z
	.object({
		type: z.literal("remove"),
		available: OutcomeAvailableSchema,
	})
	.strict()
	.meta({
		id: "RemoveOutcomeSchema",
		description:
			"Permanently remove exact Self, its owned Inventories and pending or paid work without refunds or return placement.",
	});

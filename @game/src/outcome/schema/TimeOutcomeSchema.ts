import { IdSchema } from "~/game-value/schema/IdSchema";
import { z } from "zod";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { OutcomeEnumSchema } from "./OutcomeEnumSchema";

export const TimeOutcomeSchema = z
	.object({
		available: IdSchema.optional(),
		type: OutcomeEnumSchema.extract([
			"Time",
		]),
		timeOfDayMs: GameTimeSchema.describe(
			"Absolute time of day in game milliseconds. Assigning the clock advances no simulation.",
		),
	})
	.strict()
	.meta({
		id: "TimeOutcomeSchema",
		description: "Sets the single save-backed world clock shared by every Space and Inventory.",
	});

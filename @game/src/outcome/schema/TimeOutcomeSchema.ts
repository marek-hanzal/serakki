import { OutcomeAvailableSchema } from "~/outcome/schema/OutcomeAvailableSchema";
import { z } from "zod";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { OutcomeEnumSchema } from "./OutcomeEnumSchema";

export const TimeOutcomeSchema = z
	.object({
		available: OutcomeAvailableSchema,
		type: OutcomeEnumSchema.extract([
			"Time",
		]),
		timeOfDayMs: GameTimeSchema.describe(
			"Absolute time of day set on the clock of every Space and Inventory; assigning it advances no work, timers or other simulation.",
		),
	})
	.strict()
	.meta({
		id: "TimeOutcomeSchema",
		description: "Sets the single save-backed world clock shared by every Space and Inventory.",
	});

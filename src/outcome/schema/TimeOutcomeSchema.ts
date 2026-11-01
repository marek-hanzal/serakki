import { z } from "zod";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { OutcomeEnumSchema } from "./OutcomeEnumSchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

export const TimeOutcomeSchema = z
	.object({
		type: OutcomeEnumSchema.extract([
			"Time",
		]),
		time: GameTimeSchema.describe(
			"Absolute world time of day; assigns game minutes without advancing simulation.",
		),
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "TimeOutcomeSchema",
		description: "Sets the single save-backed world clock shared by every Space and Inventory.",
	});

export type TimeOutcomeSchema = typeof TimeOutcomeSchema;
export namespace TimeOutcomeSchema {
	export type Type = z.infer<TimeOutcomeSchema>;
}

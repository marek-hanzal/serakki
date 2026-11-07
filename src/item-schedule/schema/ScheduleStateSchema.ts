import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";

/** Each authored Interval UID owns its saved phase and next-attempt random cursor. */
export const ScheduleStateSchema = z
	.record(
		IdSchema,
		z.strictObject({
			remainingMs: PositiveIntegerSchema,
			pulseSequence: z.number().int().nonnegative(),
		}),
	)
	.meta({
		id: "ScheduleStateSchema",
	});
export type ScheduleStateSchema = typeof ScheduleStateSchema;
export namespace ScheduleStateSchema {
	export type Type = z.infer<ScheduleStateSchema>;
}

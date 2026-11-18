import { z } from "zod";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";

/** Each authored Interval UID owns its remaining active-time phase. */
export const ScheduleStateSchema = z
	.record(
		IdKeySchema,
		z.strictObject({
			remainingMs: PositiveIntegerSchema,
		}),
	)
	.meta({
		id: "ScheduleStateSchema",
	});
export type ScheduleStateSchema = typeof ScheduleStateSchema;
export namespace ScheduleStateSchema {
	export type Type = z.infer<ScheduleStateSchema>;
}

import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";

/** One exact initialized instance owns its clocks. */
export const SpaceExecutionStateSchema = z
	.object({
		generation: IdSchema,
		schedule: ScheduleStateSchema.optional(),
	})
	.strict()
	.meta({
		id: "SpaceExecutionStateSchema",
	});
export type SpaceExecutionStateSchema = typeof SpaceExecutionStateSchema;
export namespace SpaceExecutionStateSchema {
	export type Type = z.infer<SpaceExecutionStateSchema>;
}

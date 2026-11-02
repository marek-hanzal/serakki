import { LineSelectionLockSchema } from "~/production-line/schema/LineSelectionLockSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";
import { ReactionStateSchema } from "~/reaction/schema/ReactionStateSchema";

/** One exact initialized instance owns its clocks and activation receipts. */
export const SpaceExecutionStateSchema = z
	.object({
		generation: IdSchema,
		schedule: ScheduleStateSchema.optional(),
		lineSelectionLocks: z.record(IdSchema, LineSelectionLockSchema).optional(),
		reactions: z.record(IdSchema, ReactionStateSchema).optional(),
		reactionSequence: NonNegativeIntegerSchema.optional(),
	})
	.strict()
	.meta({
		id: "SpaceExecutionStateSchema",
	});
export type SpaceExecutionStateSchema = typeof SpaceExecutionStateSchema;
export namespace SpaceExecutionStateSchema {
	export type Type = z.infer<SpaceExecutionStateSchema>;
}

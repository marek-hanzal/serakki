import { z } from "zod";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";

/** Save-backed phase and one-shot Lifetime receipt; zero means its stimulus was already consumed. */
export const ScheduleStateSchema = z
	.object({
		pulseSequence: z.number().int().nonnegative().optional(),
		remainingIntervalMs: PositiveIntegerSchema.optional(),
		remainingDurationMs: TimeSchema.optional(),
	})
	.strict()
	.meta({
		id: "ScheduleStateSchema",
	});
export type ScheduleStateSchema = typeof ScheduleStateSchema;
export namespace ScheduleStateSchema {
	export type Type = z.infer<ScheduleStateSchema>;
}

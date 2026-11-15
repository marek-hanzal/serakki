import { z } from "zod";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";

const count = z.int().nonnegative();
const milliseconds = z.number().nonnegative();
const totals = z.strictObject({
	advances: count,
	simulationSteps: count,
	totalMs: milliseconds,
	maxMs: milliseconds,
	over100Ms: count,
});
const peak = z.strictObject({
	sequence: count,
	simulationSteps: count,
	durationMs: milliseconds,
	itemsBefore: count,
	jobsBefore: count,
	initializedSpacesBefore: count,
	committedEvents: count,
	eventsCounted: count,
	itemMoves: count,
	itemSwaps: count,
	jobsStarted: count,
	jobsCompleted: count,
	jobsAborted: count,
});

export const EnginePerformanceWindowSchema = z.strictObject({
	sessionId: OpaqueIdSchema.max(128),
	windowMs: milliseconds,
	ts: totals,
	tsPeak: peak.optional(),
	paired: z
		.strictObject({
			ts: totals,
			rust: totals,
			rustPeak: peak,
		})
		.optional(),
});

export type EnginePerformanceWindowSchema = typeof EnginePerformanceWindowSchema;

export namespace EnginePerformanceWindowSchema {
	export type Type = z.infer<EnginePerformanceWindowSchema>;
}

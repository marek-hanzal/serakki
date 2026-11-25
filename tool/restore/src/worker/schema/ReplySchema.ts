import { z } from "zod";

const count = z.int().nonnegative();
const ms = z.number().nonnegative();

/** Settled activity and timings from the process that owns both Sessions. */
export const ReplySchema = z.strictObject({
	rssBytes: count,
	heapUsedBytes: count,
	cpuMs: ms,
	tickMs: ms.optional(),
	cycles: count,
	commands: count,
	restores: count,
	retries: count,
	workJobs: count,
	measurement: z
		.strictObject({
			saveMs: ms,
			restoreMs: ms,
			checkpointBytes: count,
		})
		.optional(),
	witness: z
		.strictObject({
			jobId: count,
			blockedSequence: count,
			retrySequence: count,
			parcelId: count,
			pulseValue: z.union([
				z.literal(1),
				z.literal(-1),
			]),
			atmosphereElapsedMs: ms,
		})
		.optional(),
});

export type ReplySchema = typeof ReplySchema;
export namespace ReplySchema {
	export type Type = z.infer<ReplySchema>;
}

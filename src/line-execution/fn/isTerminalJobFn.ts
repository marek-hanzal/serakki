import type { JobSchema } from "~/line-execution/schema/JobSchema";
import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";

/** Accepted terminal work does not depend on its source still being assigned. */
export const isTerminalJobFn = (job: JobSchema.Type) =>
	job.executionUid ===
		readLineExecutionUidFn({
			type: "lifetime",
			uid: job.lineUid,
		}) ||
	job.executionUid ===
		readLineExecutionUidFn({
			type: "units",
			uid: job.lineUid,
		});

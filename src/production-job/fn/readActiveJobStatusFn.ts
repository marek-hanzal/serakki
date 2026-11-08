import { JobStatusEnumSchema } from "~/production-job/schema/JobStatusEnumSchema";

/** Run while takes precedence over ready output; zero time alone never means completion. */
export const readActiveJobStatusFn = ({
	remainingMs,
	runnable,
}: {
	readonly remainingMs: number;
	readonly runnable: boolean;
}): JobStatusEnumSchema.Type => {
	if (!runnable) return JobStatusEnumSchema.enum.Paused;
	return remainingMs === 0
		? JobStatusEnumSchema.enum.AwaitingOutput
		: JobStatusEnumSchema.enum.Running;
};

import { Effect } from "effect";

import { resolveJobRunnableFx } from "~/line-execution/fx/resolveJobRunnableFx";
import type { createJobRunnableSnapshotFx } from "~/line-execution/fx/createJobRunnableSnapshotFx";
import type { JobSchema } from "~/line-execution/schema/JobSchema";
import { JobStatusEnumSchema } from "~/line-execution/schema/JobStatusEnumSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace resolveActiveJobStatusFx {
	export interface Props {
		readonly job: JobSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly snapshot?: createJobRunnableSnapshotFx.Result;
	}
}

/** Classifies one active job from canonical remaining-time and live-rule truth. */
export const resolveActiveJobStatusFx = Effect.fn("resolveActiveJobStatusFx")(function* ({
	job,
	runtime,
	snapshot,
}: resolveActiveJobStatusFx.Props) {
	const runnable = yield* resolveJobRunnableFx({
		job,
		runtime,
		snapshot,
	});
	if (!runnable) return JobStatusEnumSchema.enum.Paused;
	return job.remainingMs === 0
		? JobStatusEnumSchema.enum.AwaitingOutput
		: JobStatusEnumSchema.enum.Running;
});

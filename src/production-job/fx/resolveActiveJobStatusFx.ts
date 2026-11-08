import { Effect } from "effect";

import { resolveJobRunnableFx } from "~/production-job/fx/resolveJobRunnableFx";
import type { createJobRunnableSnapshotFx } from "~/production-job/fx/createJobRunnableSnapshotFx";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { readActiveJobStatusFn } from "~/production-job/fn/readActiveJobStatusFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace resolveActiveJobStatusFx {
	export interface Props {
		readonly job: JobSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly snapshot?: createJobRunnableSnapshotFx.Result;
	}
}

/** Classifies one active job from canonical remaining-time and live-rule truth. */
export const resolveActiveJobStatusFx = Effect.fnUntraced(function* ({
	job,
	runtime,
	snapshot,
}: resolveActiveJobStatusFx.Props) {
	const runnable = yield* resolveJobRunnableFx({
		job,
		runtime,
		snapshot,
	});
	return readActiveJobStatusFn({
		remainingMs: job.remainingMs,
		runnable,
	});
});

import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { createJobRunnableSnapshotFx } from "~/production-job/fx/createJobRunnableSnapshotFx";

/** Freezes continuation for the whole step cohort, including ready jobs that can only settle. */
export const resolveJobsStepRunnableFx = Effect.fnUntraced(function* ({
	jobs,
	runtime,
}: {
	readonly jobs: readonly JobSchema.Type[];
	readonly runtime: RuntimeSchema.Type;
}) {
	const runnableByJobId = new Map<IdSchema.Type, boolean>();
	if (jobs.length === 0) return runnableByJobId;
	const snapshot = yield* createJobRunnableSnapshotFx(runtime);
	for (const job of jobs) {
		runnableByJobId.set(
			job.id,
			yield* snapshot.resolveRunnableFx({
				job,
				runtime,
			}),
		);
	}
	return runnableByJobId;
});

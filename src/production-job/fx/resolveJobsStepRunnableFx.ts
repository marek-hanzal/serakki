import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { readJobRunnableSnapshotFn } from "~/production-job/fn/readJobRunnableSnapshotFn";
import { resolveSnapshotJobRunnableFx } from "~/production-job/fx/resolveSnapshotJobRunnableFx";

/** Freezes continuation for the whole step cohort, including ready jobs that can only settle. */
export const resolveJobsStepRunnableFx = Effect.fnUntraced(function* ({
	jobs,
	runtime,
}: {
	readonly jobs: readonly JobSchema.Type[];
	readonly runtime: RuntimeSchema.Type;
}) {
	const runnableByJobId = new Map<IdSchema.Type, boolean>();
	let snapshot: readJobRunnableSnapshotFn.Result | undefined;
	for (const job of jobs) {
		snapshot ??= readJobRunnableSnapshotFn(runtime);
		runnableByJobId.set(
			job.id,
			yield* resolveSnapshotJobRunnableFx({
				job,
				snapshot,
			}),
		);
	}
	return runnableByJobId;
});

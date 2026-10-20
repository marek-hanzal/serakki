import { Effect } from "effect";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import type { createJobRunnableSnapshotFx } from "~/production-job/fx/createJobRunnableSnapshotFx";
import { readJobRunBlockersFx } from "~/production-job/fx/readJobRunBlockersFx";

export namespace resolveJobRunnableFx {
	export interface Props {
		job: JobSchema.Type;
		runtime: RuntimeSchema.Type;
		readonly snapshot?: createJobRunnableSnapshotFx.Result;
	}
}

/** Resolves only live rules that may pause an already-started job. */
export const resolveJobRunnableFx = Effect.fn("resolveJobRunnableFx")(function* ({
	job,
	runtime,
	snapshot,
}: resolveJobRunnableFx.Props) {
	if (snapshot !== undefined)
		return yield* snapshot.resolveRunnableFx({
			job,
			runtime,
		});
	return (
		(yield* readJobRunBlockersFx({
			job,
			runtime,
		})).length === 0
	);
});

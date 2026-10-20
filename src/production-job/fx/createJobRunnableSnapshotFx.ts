import { Effect } from "effect";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import type { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { readJobRunnableSnapshotFn } from "~/production-job/fn/readJobRunnableSnapshotFn";
import { resolveSnapshotJobRunnableFx } from "~/production-job/fx/resolveSnapshotJobRunnableFx";

export namespace createJobRunnableSnapshotFx {
	export interface Result {
		readonly resolveRunnableFx: (props: {
			readonly job: JobSchema.Type;
			readonly runtime: RuntimeSchema.Type;
		}) => Effect.Effect<boolean, ItemNotFoundError | ItemNotOnBoardError | LineNotFoundError>;
	}
}

/** Lazily shares structural lookups for one exact Runtime; live rules are never cached. */
export const createJobRunnableSnapshotFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
) {
	let snapshot: readJobRunnableSnapshotFn.Result | undefined;
	return {
		resolveRunnableFx: Effect.fnUntraced(function* ({
			job,
			runtime: candidate,
		}: {
			readonly job: JobSchema.Type;
			readonly runtime: RuntimeSchema.Type;
		}) {
			if (candidate !== runtime)
				return yield* Effect.die(
					new Error("Job runnable snapshot does not match Runtime."),
				);
			snapshot ??= readJobRunnableSnapshotFn(runtime);
			return yield* resolveSnapshotJobRunnableFx({
				job,
				snapshot,
			});
		}),
	} satisfies createJobRunnableSnapshotFx.Result;
});

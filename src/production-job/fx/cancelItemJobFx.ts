import { Effect } from "effect";

import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { abortJobRuntimeFx } from "~/production-job/fx/abortJobRuntimeFx";
import type { JobSchema } from "~/production-job/schema/JobSchema";

export namespace cancelItemJobFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly jobId: IdSchema.Type;
	}
}

/** Completion or replacement is a no-op. Admission and cancellation use the same snapshot. */
export const cancelItemJobFx = Effect.fnUntraced(function* <Error = never, Requirements = never>(
	{ ownerItemId, jobId }: cancelItemJobFx.Props,
	admitFx?: (
		job: JobSchema.Type,
		runtime: RuntimeSchema.Type,
	) => Effect.Effect<void, Error, Requirements>,
) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const job = runtime.jobs.find(
				(candidate) => candidate.id === jobId && candidate.ownerItemId === ownerItemId,
			);
			if (job === undefined)
				return [
					false,
					runtime,
				] as const;
			if (admitFx !== undefined) yield* admitFx(job, runtime);
			const aborted = yield* abortJobRuntimeFx({
				jobId,
				reason: "player-cancelled",
				runtime,
			});
			return [
				true,
				aborted.runtime,
				aborted.facts,
			] as const;
		}),
	);
});

import { Effect } from "effect";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { LineRun } from "~/production-job/type/LineRun";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";

export namespace resolveLineStartFx {
	export interface Result {
		readonly run: LineRun.Resolution;
		readonly jobs: readonly JobSchema.Type[];
		readonly ready: boolean;
	}
}

/** A start needs one idle owner and its complete live recipe; no pending intent exists. */
export const resolveLineStartFx = Effect.fnUntraced(function* ({
	ownerItemId,
	productionUid,
	runtime,
	snapshot,
	conditionRuntime,
	conditionContextRuntime,
	conditionOrigin,
	conditionSubject,
	explain = false,
}: resolveLineRunFx.Props) {
	const run = yield* resolveLineRunFx({
		conditionRuntime,
		conditionContextRuntime,
		conditionOrigin,
		conditionSubject,
		explain,
		snapshot,
		ownerItemId,
		productionUid,
		runtime,
	});
	const jobs =
		snapshot === undefined
			? runtime.jobs.filter((job) => job.ownerItemId === ownerItemId)
			: yield* snapshot.readJobsFx({
					ownerItemId,
					runtime,
				});
	return {
		run,
		jobs,
		ready: run.ready && jobs.length === 0,
	} satisfies resolveLineStartFx.Result;
});

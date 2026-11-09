import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { createLineAdmissionSnapshotFx } from "~/production-job/fx/createLineAdmissionSnapshotFx";
import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { LineRun } from "~/production-job/type/LineRun";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace resolveLineStartFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly conditionRuntime?: RuntimeSchema.Type;
		readonly conditionContextRuntime?: RuntimeSchema.Type;
		readonly conditionOrigin?: BoardLocationSchema.Type;
		readonly conditionSubject?: RuntimeItemSchema.Type;
		readonly explain?: boolean;
		readonly snapshot?: createLineAdmissionSnapshotFx.Result;
	}
	export interface Result {
		readonly ownerItemId: IdSchema.Type;
		readonly productionUid: IdSchema.Type;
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
}: resolveLineStartFx.Props) {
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
		ownerItemId,
		productionUid,
		run,
		jobs,
		ready: run.ready && jobs.length === 0,
	} satisfies resolveLineStartFx.Result;
});

import { Effect } from "effect";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { JobQueueRequestSchema } from "~/line-execution/schema/JobQueueRequestSchema";
import { startQueuedLineRuntimeFx } from "~/line-execution/fx/startQueuedLineRuntimeFx";
import { attemptJobCompletionFx } from "~/line-execution/fx/attemptJobCompletionFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { applyOutcomeFx } from "~/outcome/fx/applyOutcomeFx";

export namespace attemptInstantLineRuntimeFx {
	export interface Props {
		readonly request: JobQueueRequestSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
	export type Result =
		| startQueuedLineRuntimeFx.Result
		| {
				readonly type: "blocked";
				readonly error: applyOutcomeFx.Block;
				readonly runtime: RuntimeSchema.Type;
		  };
}

/** One timer attempt spends and settles atomically; a blocked output preserves staged intent. */
export const attemptInstantLineRuntimeFx = Effect.fn("attemptInstantLineRuntimeFx")(function* ({
	request,
	runtime,
}: attemptInstantLineRuntimeFx.Props) {
	// The pending identity survives a blocked attempt, so settlement randomness survives too.
	const started = yield* startQueuedLineRuntimeFx({
		request,
		runtime,
		jobId: request.id,
	});
	if (
		started.type === "incomplete" ||
		!started.runtime.jobs.some((job) => job.id === started.job.id)
	)
		return started;
	const completion = yield* attemptJobCompletionFx({
		jobId: started.job.id,
		runtime: started.runtime,
	});
	if (completion.type === "blocked")
		return {
			type: "blocked",
			error: completion.error,
			runtime,
		} satisfies attemptInstantLineRuntimeFx.Result;
	const owner = yield* readRuntimeItemByIdFx({
		itemId: started.job.ownerItemId,
		runtime: started.runtime,
	});
	const { origin } = yield* readItemPhysicalContextFx({
		item: owner,
		runtime: started.runtime,
	});
	return {
		...started,
		runtime: completion.runtime,
		facts: [
			...started.facts,
			{
				type: GameEventEnumSchema.enum.JobCompleted,
				space: origin.space,
				jobId: started.job.id,
				ownerItemId: owner.id,
				itemUid: owner.item.uid,
				executionUid: started.job.executionUid,
			},
			...completion.facts,
		],
	} satisfies attemptInstantLineRuntimeFx.Result;
});

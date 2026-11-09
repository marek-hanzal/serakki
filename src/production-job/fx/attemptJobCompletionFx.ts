import type { OutcomeBlock } from "~/outcome/type/OutcomeBlock";
import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { completeJobTransitionFx } from "~/production-job/fx/completeJobTransitionFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace attemptJobCompletionFx {
	export interface Props {
		jobId: IdSchema.Type;
		runtime: RuntimeSchema.Type;
	}

	export type Result =
		| {
				type: "blocked";
				error: OutcomeBlock;
				runtime: RuntimeSchema.Type;
		  }
		| {
				type: "completed";
				facts: readonly EngineFact[];
				runtime: RuntimeSchema.Type;
				/** The preserved Job prefix after detachment, or undefined for a structural change. */
				readonly jobAppendStart: number | undefined;
		  };
}

/** Resolves one live ready Job; expected output blocks retain its already paid work. */
export const attemptJobCompletionFx = Effect.fnUntraced(function* ({
	jobId,
	runtime,
}: attemptJobCompletionFx.Props) {
	const blockedFx = (error: OutcomeBlock) =>
		Effect.succeed({
			type: "blocked",
			error,
			runtime,
		} satisfies attemptJobCompletionFx.Result);
	return yield* completeJobTransitionFx({
		jobId,
		runtime,
	}).pipe(
		Effect.map(
			(completion) =>
				({
					type: "completed",
					facts: completion.facts,
					runtime: completion.runtime,
					jobAppendStart: completion.jobAppendStart,
				}) satisfies attemptJobCompletionFx.Result,
		),
		Effect.catchTags({
			ItemHeldError: blockedFx,
			OrderUnavailableError: blockedFx,
			MoveBlockedError: blockedFx,
			PlacementUnavailableError: blockedFx,
			SpaceNotFoundError: blockedFx,
			InteractionUnavailableError: blockedFx,
			InputRunPlanInvalidError: blockedFx,
			JobOwnerBusyError: blockedFx,
			DropDestinationUnavailableError: blockedFx,
		}),
	);
});

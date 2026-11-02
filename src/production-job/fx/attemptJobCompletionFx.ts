import type { OutcomeBlock } from "~/outcome/type/OutcomeBlock";
import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { completeJobTransitionFx } from "~/production-job/fx/completeJobTransitionFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { LineSelectionUnlocksFx } from "~/production-line/context/LineSelectionUnlocksFx";
import { withLineSelectionUnlocksFx } from "~/production-line/fx/withLineSelectionUnlocksFx";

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
		  };
}

/** Resolves one live ready Job; expected output blocks retain its already paid work. */
export const attemptJobCompletionFx = Effect.fnUntraced(function* ({
	jobId,
	runtime,
}: attemptJobCompletionFx.Props) {
	const unlocks = yield* LineSelectionUnlocksFx;
	const blockedFx = (error: OutcomeBlock) =>
		unlocks.reapplyFx(runtime).pipe(
			Effect.map(
				(runtime): attemptJobCompletionFx.Result => ({
					type: "blocked",
					error,
					runtime,
				}),
			),
		);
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
				}) satisfies attemptJobCompletionFx.Result,
		),
		Effect.catchTags({
			LineSelectionLockConflictError: blockedFx,
			OrderUnavailableError: blockedFx,
			ItemOutcomeInteractionUnavailableError: blockedFx,
			MoveBlockedError: blockedFx,
			PlacementUnavailableError: blockedFx,
			SpaceNotFoundError: blockedFx,
			InteractionUnavailableError: blockedFx,
			InputRunPlanInvalidError: blockedFx,
			ItemStatefulError: blockedFx,
			JobOwnerBusyError: blockedFx,
			DropDestinationUnavailableError: blockedFx,
		}),
	);
}, withLineSelectionUnlocksFx);

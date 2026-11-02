import { retainBlockedMoveSelectionFx } from "~/item-move/fx/retainBlockedMoveSelectionFx";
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
		  };
}

/** Resolves one live ready Job; expected output blocks retain its already paid work. */
export const attemptJobCompletionFx = Effect.fn("attemptJobCompletionFx")(function* ({
	jobId,
	runtime,
}: attemptJobCompletionFx.Props) {
	const blockedFn = (error: OutcomeBlock): attemptJobCompletionFx.Result => ({
		type: "blocked",
		error,
		runtime,
	});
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
			OrderUnavailableError: (error) => Effect.succeed(blockedFn(error)),
			ItemOutcomeInteractionUnavailableError: (error) =>
				Effect.map(
					retainBlockedMoveSelectionFx({
						runtime,
						error,
					}),
					(selected) => ({
						...blockedFn(error),
						runtime: selected,
					}),
				),
			MoveBlockedError: (error) =>
				Effect.map(
					retainBlockedMoveSelectionFx({
						runtime,
						error,
					}),
					(selected) => ({
						...blockedFn(error),
						runtime: selected,
					}),
				),
			PlacementUnavailableError: (error) => Effect.succeed(blockedFn(error)),
			SpaceNotFoundError: (error) => Effect.succeed(blockedFn(error)),
			InteractionUnavailableError: (error) => Effect.succeed(blockedFn(error)),
			InputRunPlanInvalidError: (error) => Effect.succeed(blockedFn(error)),
			ItemStatefulError: (error) => Effect.succeed(blockedFn(error)),
			JobOwnerBusyError: (error) => Effect.succeed(blockedFn(error)),
			DropDestinationUnavailableError: (error) => Effect.succeed(blockedFn(error)),
		}),
	);
});

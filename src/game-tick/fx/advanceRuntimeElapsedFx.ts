import type { DropTargetReferenceError } from "~/outcome/error/DropTargetReferenceError";
import type { OrderUnavailableError } from "~/outcome/error/OrderUnavailableError";
import type { OrderReferenceError } from "~/outcome/error/OrderReferenceError";
import type { AtmosphereTransitionError } from "~/atmosphere/error/AtmosphereTransitionError";
import type { InputContextError } from "~/production-input/error/InputContextError";
import type { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import type { ItemOutcomeMergeUnavailableError } from "~/outcome/error/ItemOutcomeMergeUnavailableError";
import type { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import type { ReactionEvaluationError } from "~/reaction/error/ReactionEvaluationError";
import type { ReactionWork } from "~/reaction/type/ReactionWork";
import type { ItemLineUseNotFoundError } from "~/item-definition/error/ItemLineUseNotFoundError";
import type { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";
import type { InfluenceNotFoundError } from "~/influence/error/InfluenceNotFoundError";
import type { ItemStackFx } from "~/item-stack/context/ItemStackFx";
import type { ItemStackDepthExceededError } from "~/item-stack/error/ItemStackDepthExceededError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { Effect } from "effect";

import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { ItemJobScopedError } from "~/game-runtime/error/ItemJobScopedError";
import type { ItemStatefulError } from "~/game-runtime/error/ItemStatefulError";
import type { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { modifyRuntimeWithTransitionFx } from "~/game-runtime/fx/modifyRuntimeWithTransitionFx";
import type { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { MergeRuntimeFx } from "~/item-merge/context/MergeRuntimeFx";
import type { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import type { ItemNotOnGridError } from "~/item-location/error/ItemNotOnGridError";
import type { PlacementPlanInvalidError } from "~/item-placement/error/PlacementPlanInvalidError";
import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import type { JobNotFoundError } from "~/production-job/error/JobNotFoundError";
import type { JobNotReadyError } from "~/production-job/error/JobNotReadyError";
import type { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { JobQueueFullError } from "~/production-job/error/JobQueueFullError";
import type { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";

interface AdvanceRuntimeElapsedProps {
	readonly elapsedMs: number;
}

export namespace advanceRuntimeElapsedFx {
	export type Error =
		| DropTargetReferenceError
		| OrderReferenceError
		| OrderUnavailableError
		| OutcomeContextError
		| AtmosphereTransitionError
		| DropDestinationUnavailableError
		| ReactionEvaluationError
		| CounterEvaluationError
		| ItemOutcomeMergeUnavailableError
		| ConditionEvaluationError
		| InfluenceNotFoundError
		| SpaceNotFoundError
		| RuntimeInvalidError
		| ItemNotFoundError
		| ItemNotOnBoardError
		| ItemNotOnGridError
		| ItemStatefulError
		| PlacementPlanInvalidError
		| PlacementUnavailableError
		| LineNotFoundError
		| ItemLineUseNotFoundError
		| ItemJobScopedError
		| JobOwnerBusyError
		| JobQueueFullError
		| InputContextError
		| InputRunPlanInvalidError
		| JobNotFoundError
		| ItemStackDepthExceededError
		| JobNotReadyError
		| SpaceNotFoundError;
}

/** Replays one whole simulation-time budget inside one runtime transaction. */
export const advanceRuntimeElapsedFx: (
	props: AdvanceRuntimeElapsedProps,
) => Effect.Effect<
	ReactionWork,
	advanceRuntimeElapsedFx.Error,
	RuntimeStoreFx | GameConfigFx | MergeRuntimeFx | ItemStackFx
> = Effect.fn("advanceRuntimeElapsedFx")(function* ({ elapsedMs }: AdvanceRuntimeElapsedProps) {
	const modification = yield* modifyRuntimeWithTransitionFx(
		(runtime) =>
			Effect.gen(function* () {
				const replay = yield* replayRuntimeStepsFx({
					elapsedMs,
					runtime,
				});
				return [
					replay.reactions,
					replay.runtime,
					replay.facts,
				] as const;
			}),
		{
			navigationHistory: "settled",
		},
	);
	return modification.result;
});

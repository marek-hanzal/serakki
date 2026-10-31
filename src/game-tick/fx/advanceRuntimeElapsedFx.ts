import type { ItemOutcomeMergeUnavailableError } from "~/outcome/error/ItemOutcomeMergeUnavailableError";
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
import type { ItemUnitsUnavailableError } from "~/production-action/error/ItemUnitsUnavailableError";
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
		| ItemOutcomeMergeUnavailableError
		| ConditionEvaluationError
		| InfluenceNotFoundError
		| SpaceNotFoundError
		| RuntimeInvalidError
		| ItemNotFoundError
		| ItemUnitsUnavailableError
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
	void,
	advanceRuntimeElapsedFx.Error,
	RuntimeStoreFx | GameConfigFx | MergeRuntimeFx | ItemStackFx
> = Effect.fn("advanceRuntimeElapsedFx")(function* ({ elapsedMs }: AdvanceRuntimeElapsedProps) {
	yield* modifyRuntimeWithTransitionFx(
		(runtime) =>
			Effect.gen(function* () {
				const replay = yield* replayRuntimeStepsFx({
					elapsedMs,
					runtime,
				});
				return [
					undefined,
					replay.runtime,
					replay.facts,
				] as const;
			}),
		{
			navigationHistory: "settled",
		},
	);
});

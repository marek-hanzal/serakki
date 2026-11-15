import type { RuntimeIdentityExhaustedError } from "~/runtime-identity/error/RuntimeIdentityExhaustedError";
import type { ItemHeldError } from "~/game-runtime/error/ItemHeldError";
import type { OrderUnavailableError } from "~/outcome/error/OrderUnavailableError";
import type { OrderReferenceError } from "~/outcome/error/OrderReferenceError";
import type { AtmosphereTransitionError } from "~/atmosphere/error/AtmosphereTransitionError";
import type { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import type { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import type { ProductionLineNotFoundError } from "~/production/error/ProductionLineNotFoundError";
import type { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { Clock, Effect } from "effect";

import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { modifyRuntimeWithTransitionFx } from "~/game-runtime/fx/modifyRuntimeWithTransitionFx";
import type { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { OutcomeRuntimeFx } from "~/outcome/context/OutcomeRuntimeFx";
import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import type { JobNotFoundError } from "~/production-job/error/JobNotFoundError";
import type { JobNotReadyError } from "~/production-job/error/JobNotReadyError";
import type { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { ObserveSimulationAdvance } from "~/game-tick/context/ObserveSimulationAdvance";

interface AdvanceRuntimeElapsedProps {
	readonly elapsedMs: number;
}

export namespace advanceRuntimeElapsedFx {
	export type Error =
		| RuntimeIdentityExhaustedError
		| ItemHeldError
		| OrderReferenceError
		| OrderUnavailableError
		| OutcomeContextError
		| AtmosphereTransitionError
		| DropDestinationUnavailableError
		| CounterEvaluationError
		| ConditionEvaluationError
		| SpaceNotFoundError
		| RuntimeInvalidError
		| ItemNotFoundError
		| PlacementUnavailableError
		| ProductionLineNotFoundError
		| JobOwnerBusyError
		| InputRunPlanInvalidError
		| JobNotFoundError
		| JobNotReadyError
		| SpaceNotFoundError;
}

/** Replays one whole simulation-time budget inside one runtime transaction. */
export const advanceRuntimeElapsedFx: (
	props: AdvanceRuntimeElapsedProps,
) => Effect.Effect<
	void,
	advanceRuntimeElapsedFx.Error,
	RuntimeStoreFx | GameConfigFx | OutcomeRuntimeFx
> = Effect.fn("advanceRuntimeElapsedFx")(function* ({ elapsedMs }: AdvanceRuntimeElapsedProps) {
	const observeFn = yield* ObserveSimulationAdvance;
	const clock = observeFn === undefined ? undefined : yield* Clock.Clock;
	const startedAt = clock?.monotonicTimeNanosUnsafe();
	const modification = yield* modifyRuntimeWithTransitionFx(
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
			simulationElapsedMs: elapsedMs,
		},
	);
	if (
		observeFn !== undefined &&
		clock !== undefined &&
		startedAt !== undefined &&
		modification.transition !== null
	) {
		try {
			const finishedAt = clock.monotonicTimeNanosUnsafe();
			observeFn(modification.transition, Number(finishedAt - startedAt) / 1_000_000);
		} catch {
			// A diagnostic observer cannot change the result of an accepted advance.
		}
	}
	return modification.result;
});

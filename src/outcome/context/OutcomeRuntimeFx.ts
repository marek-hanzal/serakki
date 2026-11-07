import type { LineRun } from "~/production-job/type/LineRun";
import type { LineRunUnavailableError } from "~/production-job/error/LineRunUnavailableError";
import type { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import type { OrderUnavailableError } from "~/outcome/error/OrderUnavailableError";
import type { OrderReferenceError } from "~/outcome/error/OrderReferenceError";
import type { AtmosphereTransitionError } from "~/atmosphere/error/AtmosphereTransitionError";
import type { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";
import type { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import type { ProductionLineNotFoundError } from "~/production/error/ProductionLineNotFoundError";
import type { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import type { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { Context, type Effect } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import type { PlacementPlanInvalidError } from "~/item-placement/error/PlacementPlanInvalidError";
import type { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";

import type { ItemOutcomeInteractionUnavailableError } from "~/outcome/error/ItemOutcomeInteractionUnavailableError";

interface InteractionRuntimeProps {
	readonly rule: InteractionSchema.Type;
	readonly ruleIndex: number;
	readonly runtime: RuntimeSchema.Type;
	readonly source: RuntimeItemSchema.Type;
	readonly target: RuntimeItemSchema.Type;
	readonly visitedInteractions?: ReadonlySet<string>;
}

interface InteractionRuntimeResult {
	readonly facts: readonly EngineFact[];
	readonly runtime: RuntimeSchema.Type;
}

export type OutcomeRuntimeError =
	| MoveBlockedError
	| InteractionUnavailableError
	| AtmosphereTransitionError
	| OrderReferenceError
	| OrderUnavailableError
	| OutcomeContextError
	| DropDestinationUnavailableError
	| CounterEvaluationError
	| ConditionEvaluationError
	| ItemNotFoundError
	| JobOwnerBusyError
	| PlacementUnavailableError
	| ProductionLineNotFoundError
	| RuntimeInvalidError
	| PlacementPlanInvalidError
	| InputRunPlanInvalidError
	| SpaceNotFoundError
	| ItemOutcomeInteractionUnavailableError;

interface OutcomeRuntimeFxService {
	readonly applyInteractionFx: (
		props: InteractionRuntimeProps,
	) => Effect.Effect<
		InteractionRuntimeResult,
		OutcomeRuntimeError,
		GameConfigFx | RuntimeFx | OutcomeRuntimeFx
	>;
	readonly startProductionFx: (
		props: LineRun.StartProps,
	) => Effect.Effect<
		LineRun.StartResult,
		OutcomeRuntimeError | LineRunUnavailableError,
		GameConfigFx | RuntimeFx | OutcomeRuntimeFx
	>;
}

/**
 * Binds recursive Outcome → interaction/Production → Outcome settlement.
 * The Runtime layer supplies the concrete operations once; this contract imports
 * only their domain values, so neither runtime nor type imports form a cycle.
 */
export class OutcomeRuntimeFx extends Context.Service<OutcomeRuntimeFx, OutcomeRuntimeFxService>()(
	"OutcomeRuntimeFx",
) {
	//
}

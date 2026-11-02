import type { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import type { MoveReferenceError } from "~/item-move/error/MoveReferenceError";
import type { DropTargetReferenceError } from "~/outcome/error/DropTargetReferenceError";
import type { OrderUnavailableError } from "~/outcome/error/OrderUnavailableError";
import type { OrderReferenceError } from "~/outcome/error/OrderReferenceError";
import type { AtmosphereTransitionError } from "~/atmosphere/error/AtmosphereTransitionError";
import type { InputContextError } from "~/production-input/error/InputContextError";
import type { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";
import type { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import type { ItemLineUseNotFoundError } from "~/item-definition/error/ItemLineUseNotFoundError";
import type { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import type { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";
import type { InfluenceNotFoundError } from "~/influence/error/InfluenceNotFoundError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { Context, type Effect } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { ItemJobScopedError } from "~/game-runtime/error/ItemJobScopedError";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import type { ItemNotOnGridError } from "~/item-location/error/ItemNotOnGridError";
import type { ItemStatefulError } from "~/game-runtime/error/ItemStatefulError";
import type { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { JobNotFoundError } from "~/production-job/error/JobNotFoundError";
import type { JobNotReadyError } from "~/production-job/error/JobNotReadyError";
import type { JobQueueFullError } from "~/production-job/error/JobQueueFullError";
import type { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import type { PlacementPlanInvalidError } from "~/item-placement/error/PlacementPlanInvalidError";
import type { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";

import type { ItemOutcomeInteractionUnavailableError } from "~/outcome/error/ItemOutcomeInteractionUnavailableError";

interface InteractionRuntimeProps {
	readonly rule: InteractionSchema.Type;
	readonly ruleIndex: number;
	readonly runtime: RuntimeSchema.Type;
	readonly source: BoardRuntimeItemSchema.Type;
	readonly target: BoardRuntimeItemSchema.Type;
	readonly visitedInteractions?: ReadonlySet<string>;
}

interface InteractionRuntimeResult {
	readonly moveSelectionChanges?: readonly string[];
	readonly facts: readonly EngineFact[];
	readonly runtime: RuntimeSchema.Type;
}

export type InteractionRuntimeError =
	| MoveBlockedError
	| MoveReferenceError
	| InteractionUnavailableError
	| AtmosphereTransitionError
	| DropTargetReferenceError
	| OrderReferenceError
	| OrderUnavailableError
	| OutcomeContextError
	| DropDestinationUnavailableError
	| CounterEvaluationError
	| ConditionEvaluationError
	| InfluenceNotFoundError
	| ItemJobScopedError
	| ItemNotFoundError
	| ItemNotOnBoardError
	| ItemNotOnGridError
	| ItemStatefulError
	| JobOwnerBusyError
	| PlacementUnavailableError
	| LineNotFoundError
	| ItemLineUseNotFoundError
	| RuntimeInvalidError
	| PlacementPlanInvalidError
	| InputContextError
	| InputRunPlanInvalidError
	| JobNotFoundError
	| JobNotReadyError
	| JobQueueFullError
	| SpaceNotFoundError
	| ItemOutcomeInteractionUnavailableError;

interface InteractionRuntimeFxService {
	readonly applyFx: (
		props: InteractionRuntimeProps,
	) => Effect.Effect<
		InteractionRuntimeResult,
		InteractionRuntimeError,
		GameConfigFx | RuntimeFx | InteractionRuntimeFx
	>;
}

/**
 * Transaction capability for recursive Outcome → Apply/Receive settlement.
 * A direct import would cycle through Outcome and Apply/Receive application;
 * the runtime layer binds the one canonical interaction operation once per game.
 */
export class InteractionRuntimeFx extends Context.Service<
	InteractionRuntimeFx,
	InteractionRuntimeFxService
>()("InteractionRuntimeFx") {
	//
}

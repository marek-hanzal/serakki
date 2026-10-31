import type { LineExecutionNotFoundError } from "~/line-execution/error/LineExecutionNotFoundError";
import type { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";
import type { InfluenceNotFoundError } from "~/influence/error/InfluenceNotFoundError";
import type { ItemStackDepthExceededError } from "~/item-stack/error/ItemStackDepthExceededError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import type { MergeTransportUnavailableError } from "~/item-merge/error/MergeTransportUnavailableError";
import { Context, type Effect } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import type { ItemJobScopedError } from "~/game-runtime/error/ItemJobScopedError";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import type { ItemNotOnGridError } from "~/item-location/error/ItemNotOnGridError";
import type { ItemStatefulError } from "~/game-runtime/error/ItemStatefulError";
import type { JobOwnerBusyError } from "~/line-execution/error/JobOwnerBusyError";
import type { JobNotFoundError } from "~/line-execution/error/JobNotFoundError";
import type { JobNotReadyError } from "~/line-execution/error/JobNotReadyError";
import type { JobQueueFullError } from "~/line-execution/error/JobQueueFullError";
import type { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import type { ItemUnitsUnavailableError } from "~/production-action/error/ItemUnitsUnavailableError";
import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import type { PlacementPlanInvalidError } from "~/item-placement/error/PlacementPlanInvalidError";
import type { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import type { PreviousSpaceUnavailableError } from "~/item-merge/error/PreviousSpaceUnavailableError";

import type { ItemOutcomeMergeUnavailableError } from "~/outcome/error/ItemOutcomeMergeUnavailableError";

interface MergeRuntimeProps {
	readonly rule: MergeSchema.Type;
	readonly ruleIndex: number;
	readonly runtime: RuntimeSchema.Type;
	readonly source: BoardRuntimeItemSchema.Type;
	readonly target: BoardRuntimeItemSchema.Type;
	readonly visitedMerges?: ReadonlySet<string>;
}

interface MergeRuntimeResult {
	readonly facts: readonly EngineFact[];
	readonly runtime: RuntimeSchema.Type;
}

export type MergeRuntimeError =
	| ConditionEvaluationError
	| InfluenceNotFoundError
	| ItemJobScopedError
	| ItemNotFoundError
	| ItemNotOnBoardError
	| ItemNotOnGridError
	| ItemStatefulError
	| JobOwnerBusyError
	| ItemUnitsUnavailableError
	| PlacementUnavailableError
	| LineNotFoundError
	| LineExecutionNotFoundError
	| RuntimeInvalidError
	| PlacementPlanInvalidError
	| InputRunPlanInvalidError
	| JobNotFoundError
	| JobNotReadyError
	| JobQueueFullError
	| PreviousSpaceUnavailableError
	| MergeTransportUnavailableError
	| SpaceNotFoundError
	| ItemOutcomeMergeUnavailableError
	| ItemStackDepthExceededError;

interface MergeRuntimeFxService {
	readonly applyFx: (
		props: MergeRuntimeProps,
	) => Effect.Effect<
		MergeRuntimeResult,
		MergeRuntimeError,
		GameConfigFx | RuntimeFx | MergeRuntimeFx
	>;
}

/**
 * Transaction capability for recursive Outcome → Merge settlement.
 * A direct import would cycle through Merge outcomes and unit-terminal settlement;
 * the runtime layer binds the one canonical merge operation once per game.
 */
export class MergeRuntimeFx extends Context.Service<MergeRuntimeFx, MergeRuntimeFxService>()(
	"MergeRuntimeFx",
) {
	//
}

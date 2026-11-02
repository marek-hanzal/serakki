import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";

/** Attempt-local selection context; only the pool and Line identity enter resolved Outcomes. */
export interface LineSelection {
	readonly pool: LineSelectionPool;
	readonly lineUid: IdSchema.Type;
	readonly unlockEvaluation?: LineSelection.UnlockEvaluation;
}

export namespace LineSelection {
	/** One false Unlock evaluation, reusable only with the exact inputs of its producing attempt. */
	export interface UnlockEvaluation {
		readonly conditionUid: IdSchema.Type;
		readonly definitions: ConditionDefinitions;
		readonly runtime: RuntimeSchema.Type;
		readonly contextRuntime: RuntimeSchema.Type;
		readonly origin: BoardLocationSchema.Type;
		readonly subjectItemId?: IdSchema.Type;
		readonly subject?: RuntimeItemSchema.Type;
		readonly config?: GameConfig;
	}
}

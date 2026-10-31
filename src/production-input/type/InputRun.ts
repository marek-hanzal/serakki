import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import type { ModeSchema } from "~/production-input/schema/ModeSchema";
import type { MaterialQuantitySchema } from "~/production-input/schema/MaterialQuantitySchema";

/** Internal readiness and exact mutation plans for one configured line input. */
export namespace InputRun {
	export interface ItemPlan {
		readonly itemId: IdSchema.Type;
	}

	export interface Plan {
		readonly type: "materials";
		readonly mode: ModeSchema.Type;
		readonly quantity: NonNegativeIntegerSchema.Type;
		readonly item: readonly ItemPlan[];
	}

	export interface MaterialResolution {
		readonly type: "materials";
		readonly mode: ModeSchema.Type;
		readonly required: MaterialQuantitySchema.Type;
		readonly storedQuantity: NonNegativeIntegerSchema.Type;
		readonly maxStoredQuantity?: NonNegativeIntegerSchema.Type;
		readonly runQuantity: NonNegativeIntegerSchema.Type;
		readonly missingQuantity: NonNegativeIntegerSchema.Type;
		readonly availableCapacity?: NonNegativeIntegerSchema.Type;
		readonly ready: boolean;
	}

	export interface Resolution {
		readonly resolution: MaterialResolution;
		readonly plan?: Plan;
	}
}

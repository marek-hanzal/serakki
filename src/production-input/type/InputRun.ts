import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import type { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import type { ModeSchema } from "~/production-input/schema/ModeSchema";
import type { MaterialQuantitySchema } from "~/production-input/schema/MaterialQuantitySchema";

/** Internal readiness and exact mutation plans for one configured line input. */
export namespace InputRun {
	export interface UnitPlan {
		readonly itemId: IdSchema.Type;
		readonly cost: PositiveIntegerSchema.Type;
	}

	export interface ItemPlan {
		readonly itemId: IdSchema.Type;
	}

	export interface MaterialPlan {
		readonly type: "materials";
		readonly mode: ModeSchema.Type;
		readonly quantity: NonNegativeIntegerSchema.Type;
		readonly units?: UnitPlan;
		readonly item: readonly ItemPlan[];
	}

	export interface UnitsPlan {
		readonly type: "units";
		readonly units: UnitPlan;
	}

	export type Plan = MaterialPlan | UnitsPlan;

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

	export interface UnitsResolution {
		readonly type: "units";
		readonly ready: boolean;
		readonly targetItemId?: IdSchema.Type;
	}

	export type InputResolution = MaterialResolution | UnitsResolution;

	export interface Resolution {
		readonly resolution: InputResolution;
		readonly plan?: Plan;
	}
}

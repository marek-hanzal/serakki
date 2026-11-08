import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import type { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";

/** Internal readiness and exact mutation plans for one configured line input. */
export namespace InputRun {
	export interface ItemPlan {
		readonly itemId: IdSchema.Type;
	}

	export interface Plan {
		readonly item: readonly ItemPlan[];
	}

	export interface MaterialResolution {
		readonly required: PositiveIntegerSchema.Type;
		readonly availableQuantity: NonNegativeIntegerSchema.Type;
		readonly missingQuantity: NonNegativeIntegerSchema.Type;
		readonly ready: boolean;
	}

	export interface Resolution {
		readonly resolution: MaterialResolution;
		readonly plan?: Plan;
	}
}

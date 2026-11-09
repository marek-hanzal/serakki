import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

/** Internal readiness and exact mutation plans for one configured line input. */
export namespace InputRun {
	export interface ItemPlan {
		readonly itemId: IdSchema.Type;
	}

	export interface Plan {
		readonly item: readonly ItemPlan[];
	}

	export interface MaterialResolution {
		readonly availableQuantity: NonNegativeIntegerSchema.Type;
		readonly missingQuantity: NonNegativeIntegerSchema.Type;
		readonly ready: boolean;
	}

	export interface Resolution {
		readonly resolution: MaterialResolution;
		readonly plan?: Plan;
	}
}

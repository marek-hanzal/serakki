import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";

/** Reified operations retain participants, scheduling, guards, costs and all alternative groups. */
export type GraphOperation = {
	readonly id: string;
	readonly owner: string;
	readonly source: readonly (string | number)[];
} & (
	| {
			readonly kind: "line";
			readonly data: ProductionLineSchema.Type;

			readonly default: boolean;
			/** Possible authored Self namespaces selected by the concrete use, independently of the author. */
			readonly selfItemUids?: readonly string[];
	  }
	| {
			readonly kind: "interaction";
			readonly data: InteractionSchema.Type;
	  }
	| {
			readonly kind: "interaction-branch";
			readonly data: InteractionBranchSchema.Type;
			readonly interaction: Pick<
				InteractionSchema.Type,
				"uid" | "on" | "selector" | "available"
			>;
			readonly branch: InteractionSchema.Participant;
			readonly selfItemUids: readonly string[];
	  }
	| {
			readonly kind: "reaction";
			readonly data: ReactionSchema.Type;
	  }
	| {
			readonly kind: "interval";
			readonly data: IntervalSchema.Type;
	  }
);

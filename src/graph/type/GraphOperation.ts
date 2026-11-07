import type { GraphLineUse } from "~/graph/type/GraphLineUse";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";

/** Reified operations retain participants, scheduling, guards, costs and all alternative groups. */
export type GraphOperation = {
	readonly id: string;
	readonly owner: string;
	readonly source: readonly (string | number)[];
} & (
	| {
			readonly kind: "line";
			readonly data: LineSchema.Type;
			readonly execution: GraphLineUse;
			readonly executionSource: readonly (string | number)[];
			/** Possible authored Self namespaces selected by the concrete use, independently of the author. */
			readonly selfItemUids?: readonly string[];
	  }
	| {
			readonly kind: "interaction";
			readonly data: InteractionSchema.Type;
	  }
	| {
			readonly kind: "interaction-branch";
			readonly data: DirectOutcomePlanSchema.Type;
			readonly interaction: Pick<
				InteractionSchema.Type,
				"uid" | "on" | "selector" | "available"
			>;
			readonly branch: InteractionSchema.Participant;
			readonly selfItemUids: readonly string[];
	  }
	| {
			readonly kind: "reaction";
			readonly data: Extract<
				ReactionSchema.Type,
				{
					type: "sequence";
				}
			>;
	  }
	| {
			readonly kind: "interval";
			readonly data: IntervalSchema.Type;
	  }
);

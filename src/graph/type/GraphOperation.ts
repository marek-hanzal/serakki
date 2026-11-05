import type { GraphLineUse } from "~/graph/type/GraphLineUse";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";

/** Reified operations retain participants, scheduling, guards, costs and all alternative groups. */
export type GraphOperation = {
	readonly id: string;
	readonly owner: string;
	readonly source: readonly (string | number)[];
} & (
	| {
			readonly kind: "line";
			readonly data: LineSchema.Type;
			readonly execution?: GraphLineUse;
			readonly interactionAvailableConditionUid?: string;
			readonly executionSource?: readonly (string | number)[];
			/** Possible authored Self namespaces selected by the concrete use, independently of the author. */
			readonly selfItemUids?: readonly string[];
	  }
	| {
			readonly kind: "interaction";
			readonly data: InteractionSchema.Type;
	  }
	| {
			readonly kind: "lifetime";
			readonly data: LifetimeSchema.Type;
	  }
	| {
			readonly kind: "interval";
			readonly data: IntervalSchema.Type;
	  }
);

import type { LineExecutionDefinition } from "~/line-execution/type/LineExecutionDefinition";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { UnitsSchema } from "~/item-definition/schema/UnitsSchema";

/** Reified operations retain participants, scheduling, guards, costs and all alternative groups. */
export type GraphOperation = {
	readonly id: string;
	readonly owner: string;
	readonly source: readonly (string | number)[];
} & (
	| {
			readonly kind: "line";
			readonly data: LineSchema.Type;
			readonly execution?: LineExecutionDefinition;
			readonly executionSource?: readonly (string | number)[];
	  }
	| {
			readonly kind: "merge";
			readonly data: MergeSchema.Type;
	  }
	| {
			readonly kind: "lifetime";
			readonly data: LifetimeSchema.Type;
	  }
	| {
			readonly kind: "interval";
			readonly data: IntervalSchema.Type;
	  }
	| {
			readonly kind: "depletion";
			readonly data: UnitsSchema.Type;
	  }
);

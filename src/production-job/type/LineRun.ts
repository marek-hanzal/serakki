import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { TimeSchema } from "~/game-value/schema/TimeSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import type { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

/** Internal snapshot-derived readiness and exact mutation plan for one product line. */
export namespace LineRun {
	export interface Plan {
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly lineUid: IdSchema.Type;
		readonly runtimeMs: TimeSchema.Type;
		readonly input: readonly InputRun.Plan[];
	}

	export interface Resolution {
		readonly ownerItemId: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly visible: boolean;
		readonly available: boolean;
		readonly availability: evaluateConditionGateFx.Result;
		readonly runtimeMs: TimeSchema.Type | undefined;
		readonly input: readonly InputRun.Resolution[];
		readonly ready: boolean;
		readonly plan?: Plan;
	}
}

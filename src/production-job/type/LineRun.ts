import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { TimeSchema } from "~/game-value/schema/TimeSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import type { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

/** Production start values, snapshot-derived readiness and exact payment plans. */
export namespace LineRun {
	export interface StartProps {
		readonly ownerItemId: IdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly conditionRuntime?: RuntimeSchema.Type;
		readonly conditionOrigin?: BoardLocationSchema.Type;
		readonly conditionSubject?: RuntimeItemSchema.Type;
	}
	export interface StartResult {
		readonly job: JobSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly facts: readonly EngineFact[];
	}

	export interface Plan {
		readonly ownerItemId: IdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly runtimeMs: TimeSchema.Type;
		readonly input: readonly InputRun.Plan[];
	}

	export interface Resolution {
		readonly ownerItemId: IdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly available: boolean;
		readonly availability: evaluateConditionGateFx.Result;
		readonly runWhile: evaluateConditionGateFx.Result;
		readonly runtimeMs: TimeSchema.Type;
		readonly input: readonly InputRun.Resolution[];
		readonly ready: boolean;
		readonly plan?: Plan;
	}
}

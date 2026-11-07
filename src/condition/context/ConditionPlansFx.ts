import { Context } from "effect";
import type { compileConditionPlansFn } from "~/condition/fn/compileConditionPlansFn";

/** One exact Config's immutable boolean/admission programs, without world observations. */
export class ConditionPlansFx extends Context.Service<
	ConditionPlansFx,
	compileConditionPlansFn.Plans
>()("ConditionPlansFx") {}

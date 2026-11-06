import { Context } from "effect";
import type { compileConditionFn } from "~/condition/fn/compileConditionFn";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";

/** One admitted game's immutable group programs. They contain no world observations. */
export class ConditionPlansFx extends Context.Service<
	ConditionPlansFx,
	ReadonlyMap<ConditionSchema.Group, readonly compileConditionFn.Step[]>
>()("ConditionPlansFx") {}

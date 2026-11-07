import { compileConditionFn } from "~/condition/fn/compileConditionFn";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";

/** Immutable authored programs shared by readers, never evaluated world facts. */
export const compileConditionPlansFn = (
	definitions: readonly ConditionDefinitions[],
): ReadonlyMap<ConditionSchema.Group, readonly compileConditionFn.Step[]> => {
	const plans = new Map<ConditionSchema.Group, readonly compileConditionFn.Step[]>();
	for (const owner of definitions)
		for (const { root } of owner.conditions)
			if (root.type === "group") plans.set(root, compileConditionFn(root));
	return plans;
};

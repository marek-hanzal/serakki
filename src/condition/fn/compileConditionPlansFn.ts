import { compileConditionFn } from "~/condition/fn/compileConditionFn";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";

export namespace compileConditionPlansFn {
	export interface Plans {
		readonly config: GameConfig;
		readonly byRoot: ReadonlyMap<ConditionSchema.Node, compileConditionFn.Plan>;
	}
}

/** Immutable authored programs shared by readers, never evaluated world facts. */
export const compileConditionPlansFn = (config: GameConfig): compileConditionPlansFn.Plans => {
	const byRoot = new Map<ConditionSchema.Node, compileConditionFn.Plan>();
	for (const owner of [
		...config.itemById.values(),
		...config.spaces,
	])
		for (const { root } of owner.conditions)
			if (!byRoot.has(root))
				byRoot.set(
					root,
					compileConditionFn({
						root,
						config,
					}),
				);
	return {
		config,
		byRoot,
	};
};

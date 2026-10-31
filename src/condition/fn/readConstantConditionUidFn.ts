import { readConstantConditionFn } from "~/condition/fn/readConstantConditionFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Finds authored constant truth without trusting names, evaluating live facts or creating definitions. */
export const readConstantConditionUidFn = (
	value: boolean,
	catalog: Pick<GameConfig, "conditions" | "ruleSets">,
): IdSchema.Type | undefined =>
	catalog.conditions.find(
		(condition) => readConstantConditionFn(condition, catalog.ruleSets) === value,
	)?.uid;

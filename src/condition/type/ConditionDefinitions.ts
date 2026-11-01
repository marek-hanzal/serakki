import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";

/** Authored local logic is independent of the runtime subject and spatial origin. */
export interface ConditionDefinitions {
	readonly uid: IdSchema.Type;
	readonly conditions: readonly ConditionSchema.Type[];
	readonly ruleSets: readonly RuleSetSchema.Type[];
}

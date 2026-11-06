import type { IdSchema } from "~/game-value/schema/IdSchema";

export interface ConditionResult {
	readonly active: boolean;
	readonly hint?: string;
	readonly conditionUid: IdSchema.Type;
	readonly ruleSetUid?: IdSchema.Type;
	readonly ruleIndex: number;
}

import type { IdSchema } from "~/game-value/schema/IdSchema";

export interface ConditionResult {
	readonly active: boolean;
	readonly hint?: string;
	readonly ruleSetUid: IdSchema.Type;
	readonly ruleIndex: number;
	readonly hintField: "hintTrue" | "hintFalse";
}

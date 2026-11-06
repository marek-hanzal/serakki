import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace readLineBlockingHintFn {
	export interface Result {
		readonly hint: string;
		readonly conditionUid: IdSchema.Type;
	}
}

/** Hidden Lines have no hint; an unmet availability Condition identifies its Condition. */
export const readLineBlockingHintFn = ({
	gate,
	visible,
}: {
	readonly gate: evaluateConditionGateFx.Result;
	readonly visible: boolean;
}): readLineBlockingHintFn.Result | undefined => {
	if (!visible || gate.active) return undefined;
	return gate.hint === undefined
		? undefined
		: {
				hint: gate.hint,
				conditionUid: gate.conditionUid,
			};
};

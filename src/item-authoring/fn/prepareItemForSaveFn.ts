import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { bindSelfPaidUnitsInputsToOwnerFn } from "./bindSelfPaidUnitsInputsToOwnerFn";
import { createItemAuthoringValidatorFn } from "./createItemAuthoringValidatorFn";
import { readItemSchemaIssuesFn } from "./readItemSchemaIssuesFn";

export namespace prepareItemForSaveFn {
	export type Result =
		| {
				readonly success: true;
				readonly item: ItemSchema.Type;
		  }
		| {
				readonly success: false;
				readonly kind: "schema" | "authoring";
				readonly issues: readonly createItemAuthoringValidatorFn.Issue[];
		  };

	export interface Props {
		readonly candidate: unknown;
		readonly config: GameConfig;
	}
}

/** One item-local authoring decision shared by Editor forms and all item write paths. */
export const prepareItemForSaveFn = ({
	candidate,
	config,
}: prepareItemForSaveFn.Props): prepareItemForSaveFn.Result => {
	const parsed = ItemSchema.safeParse(candidate);
	if (!parsed.success)
		return {
			success: false,
			kind: "schema",
			issues: readItemSchemaIssuesFn(candidate, parsed.error).map(({ path, message }) => ({
				path,
				message,
			})),
		};
	const item = {
		...parsed.data,
		lines: bindSelfPaidUnitsInputsToOwnerFn(parsed.data.lines, parsed.data.uid),
	};
	const issues = createItemAuthoringValidatorFn(config)(item);
	return issues.length > 0
		? {
				success: false,
				kind: "authoring",
				issues,
			}
		: {
				success: true,
				item,
			};
};

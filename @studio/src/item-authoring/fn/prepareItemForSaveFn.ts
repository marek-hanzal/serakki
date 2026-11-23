import type { z } from "zod";
import { readOutcomeSchemaIssuesFn } from "~studio/production-authoring/fn/readOutcomeSchemaIssuesFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { createItemAuthoringValidatorFn } from "./createItemAuthoringValidatorFn";

export namespace prepareItemForSaveFn {
	export type Result =
		| {
				readonly success: true;
				readonly item: ItemSchema.Type;
		  }
		| {
				readonly success: false;
				readonly kind: "schema";
				/** Schema issues keep their Zod details so forms can phrase corrections. */
				readonly issues: readonly z.core.$ZodIssue[];
		  }
		| {
				readonly success: false;
				readonly kind: "authoring";
				readonly issues: readonly createItemAuthoringValidatorFn.Issue[];
		  };

	export interface Props {
		readonly candidate: unknown;
		readonly config: GameConfig;
		readonly referenceBaseline?: GameConfig;
		/** The validator already prepared for `config`; a form reuses it across its parses instead of rebuilding it. */
		readonly validateFn?: ReturnType<typeof createItemAuthoringValidatorFn>;
	}
}

/** One item-local authoring decision shared by Studio forms and all item write paths. */
export const prepareItemForSaveFn = ({
	candidate,
	config,
	referenceBaseline,
	validateFn,
}: prepareItemForSaveFn.Props): prepareItemForSaveFn.Result => {
	const parsed = ItemSchema.safeParse(candidate);
	if (!parsed.success)
		return {
			success: false,
			kind: "schema",
			issues: readOutcomeSchemaIssuesFn(parsed.error.issues, candidate),
		};
	const item = parsed.data;
	const issues = (validateFn ?? createItemAuthoringValidatorFn(config, referenceBaseline))(item);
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

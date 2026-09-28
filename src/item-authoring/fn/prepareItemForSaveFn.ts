import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { bindSelfPaidUnitsInputsToOwnerFn } from "./bindSelfPaidUnitsInputsToOwnerFn";
import { readItemAuthoringIssuesFn } from "./readItemAuthoringIssuesFn";

export namespace prepareItemForSaveFn {
	export type Result =
		| {
				readonly success: true;
				readonly item: ItemSchema.Type;
		  }
		| {
				readonly success: false;
				readonly kind: "schema" | "authoring";
				readonly issues: readonly readItemAuthoringIssuesFn.Issue[];
		  };

	export interface Props {
		readonly candidate: unknown;
		readonly config: GameConfigSchema.Type;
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
			issues: parsed.error.issues.map(({ path, message }) => ({
				path,
				message,
			})),
		};
	const item = {
		...parsed.data,
		lines: bindSelfPaidUnitsInputsToOwnerFn(parsed.data.lines, parsed.data.uid),
	};
	const issues = readItemAuthoringIssuesFn(item, config);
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

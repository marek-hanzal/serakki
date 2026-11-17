import { match } from "ts-pattern";
import type { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";

/** Native rejection keeps the exact witness and hint presence; its authored text belongs to the host. */
export const projectNativeInteractionFailureFn = (error: InteractionUnavailableError) => ({
	interactionUid: error.interactionUid,
	branch: error.branch,
	detail: match(error.detail)
		.with(
			{
				reason: "availability-unmet",
			},
			({ reason, condition }) => ({
				reason,
				condition: {
					active: condition.active,
					conditionUid: condition.conditionUid,
					hasHint: condition.hint !== undefined,
					...(condition.ruleSetUid === undefined
						? {}
						: {
								ruleSetUid: condition.ruleSetUid,
							}),
					ruleIndex: condition.ruleIndex,
				},
			}),
		)
		.with(
			{
				reason: "subject-changed",
			},
			({ reason, itemId }) => ({
				reason,
				itemId,
			}),
		)
		.exhaustive(),
});

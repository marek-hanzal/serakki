import { match, P } from "ts-pattern";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeConditionsSchema } from "~/outcome/schema/OutcomeConditionsSchema";

/** Only the conditional variant owns local eligibility references. */
export const readOutcomeConditionsFn = (
	outcome: OutcomeSchema.Type,
): OutcomeConditionsSchema.Type | undefined =>
	match(outcome)
		.with(
			{
				enable: P.string,
				disable: P.string,
			},
			({ enable, disable }) => ({
				enable,
				disable,
			}),
		)
		.otherwise(() => undefined);

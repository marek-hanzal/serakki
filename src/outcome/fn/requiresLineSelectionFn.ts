import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";

/** Capability admission includes gated, unselected and zero-chance Lock leaves. */
export const requiresLineSelectionFn = (outcome: OutcomeTableSchema.Type | undefined): boolean =>
	readOutcomeSetsFn(outcome).some((set) =>
		readOutcomeRollsFn(set).some((roll) => roll.outcome.some(({ type }) => type === "lock")),
	);

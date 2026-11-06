import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";

const hasLockFn = (outcomes: readonly OutcomeSchema.Type[]) =>
	outcomes.some(({ type }) => type === "lock");

const blockRequiresLineSelectionFn = (
	block: OutcomeSequenceSchema.Type | OutcomeRollsSchema.Type,
): boolean =>
	block.type === "sequence"
		? hasLockFn(block.outcome)
		: block.roll.some(({ outcome }) => hasLockFn(outcome));

/** Capability admission includes gated, unselected and zero-chance Lock leaves. */
export const requiresLineSelectionFn = (outcome: OutcomePlanSchema.Type | undefined): boolean => {
	if (outcome === undefined) return false;
	return outcome.type === "roll-set"
		? outcome.sets.some(blockRequiresLineSelectionFn)
		: blockRequiresLineSelectionFn(outcome);
};

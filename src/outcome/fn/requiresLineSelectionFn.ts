import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";

/** Capability admission includes gated, unselected and zero-chance Lock leaves. */
export const requiresLineSelectionFn = (outcome: OutcomeTableSchema.Type | undefined): boolean =>
	outcome?.some((set) =>
		set.roll.some((roll) => roll.outcome.some(({ type }) => type === "lock")),
	) ?? false;

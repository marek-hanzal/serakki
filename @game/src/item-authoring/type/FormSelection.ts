import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";

/** Exact nested editor destinations retained within one Item draft. */
export interface FormSelection {
	readonly inputIndex?: number;
	readonly ruleIndex?: number;
	readonly interactionIndex?: number;
	readonly interactionBranch?: InteractionSchema.Participant;
	readonly outcomeSetIndex?: number;
	readonly outcomeRollIndex?: number;
	readonly outcomeIndex?: number;
	readonly ruleSetUid?: number;
	readonly conditionUid?: number;
	readonly counterUid?: number;
	readonly intervalUid?: number;
	readonly productionUid?: number;
}

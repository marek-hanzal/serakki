import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";

/** Exact nested editor destinations retained within one Item draft. */
export interface FormSelection {
	readonly inputIndex?: number;
	readonly ruleIndex?: number;
	readonly whenIndex?: number;
	readonly interactionIndex?: number;
	readonly interactionBranch?: InteractionSchema.Participant;
	readonly outcomeSetIndex?: number;
	readonly outcomeRollIndex?: number;
	readonly outcomeIndex?: number;
	readonly lineUid?: string;
	readonly ruleSetUid?: string;
	readonly conditionUid?: string;
	readonly counterUid?: string;
	readonly counterBound?: "min" | "max";
	readonly reactionUid?: string;
	readonly influenceUid?: string;
	readonly productionUid?: string;
}

import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { LineTriggerEnumSchema } from "~/item-definition/schema/LineTriggerEnumSchema";

export type GraphDiscoveryOperation = {
	readonly id: string;
	readonly title: string;
	readonly owner: string;
	readonly hasOutcomes: boolean;
} & (
	| {
			readonly kind: "line";
			readonly lineUid: string;
			readonly outcomeForm?: OutcomePlanSchema.Type["type"];
			readonly selfItemUids?: readonly string[];
			readonly artworkUid?: string;
			readonly executionUid?: string;
			readonly consumer?: "production" | "interval" | "reaction";
			readonly reactionTitle?: string;
			readonly intervalUid?: string;
			readonly reactionConditionUid?: string;
			readonly runtimeSeconds?: number;
			readonly default?: boolean;
			readonly trigger?: LineTriggerEnumSchema.Type;
			readonly weight?: number;
			readonly visibleConditionUid?: string;
			readonly availableConditionUid?: string;
	  }
	| {
			readonly kind: "interaction";
			readonly on: InteractionSchema.Type["on"];
			readonly availableConditionUid?: string;
			readonly draggedOutcomeCount?: number;
			readonly targetOutcomeCount?: number;
			readonly ownership: "source" | "receiver";
			readonly selectorType: "item" | "group" | "any";
			readonly target?: string;
			readonly targetGroup?: string;
	  }
	| {
			readonly kind: "interaction-branch";
			readonly on: InteractionSchema.Type["on"];
			readonly outcomeForm: OutcomePlanSchema.Type["type"];
			readonly interactionUid: string;
			readonly interactionBranch: "dragged" | "target";
			readonly availableConditionUid?: string;
			readonly interactionAvailableConditionUid?: string;
			readonly selfItemUids: readonly string[];
	  }
	| {
			readonly kind: "reaction";
			readonly outcomeForm: "sequence";
			readonly reactionUid: string;
			readonly reactionConditionUid: string;
			readonly availableConditionUid?: string;
			readonly selfItemUids: readonly string[];
	  }
	| {
			readonly kind: "interval";
			readonly intervalUid: string;
			readonly intervalSeconds: number;
			readonly outcomeForm?: OutcomePlanSchema.Type["type"];
			readonly availableConditionUid?: string;
	  }
);

import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";

export type GraphDiscoveryOperation = {
	readonly id: string;
	readonly title: string;
	readonly owner: string;
	readonly hasOutcomes: boolean;
} & (
	| {
			readonly kind: "line";
			readonly lineUid: number;
			readonly outcomeForm: OutcomePlanSchema.Type["type"];
			readonly selfItemUids?: readonly number[];
			readonly runtimeSeconds?: number;
			readonly visibleConditionUid?: number;
			readonly runWhileConditionUid?: number;
			readonly availableConditionUid?: number;
	  }
	| {
			readonly kind: "interaction";
			readonly on: InteractionSchema.Type["on"];
			readonly draggedOutcomeCount?: number;
			readonly targetOutcomeCount?: number;
			readonly ownership: "source" | "receiver";
			readonly selectorType: "item" | "group" | "any";
			readonly target?: string;
			readonly targetGroupUid?: number;
	  }
	| {
			readonly kind: "interaction-branch";
			readonly on: InteractionSchema.Type["on"];
			readonly outcomeForm: OutcomePlanSchema.Type["type"];
			readonly interactionUid: number;
			readonly interactionBranch: "dragged" | "target";
			readonly availableConditionUid?: number;
			readonly selfItemUids: readonly number[];
	  }
	| {
			readonly kind: "interval";
			readonly intervalUid: number;
			readonly intervalSeconds: number;
			readonly outcomeForm: OutcomePlanSchema.Type["type"];
			readonly availableConditionUid?: number;
	  }
);

import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import type { LineTriggerEnumSchema } from "~/item-definition/schema/LineTriggerEnumSchema";
import type { LineUseCauseSchema } from "~/item-definition/schema/LineUseCauseSchema";

export type GraphDiscoveryOperation = {
	readonly id: string;
	readonly title: string;
	readonly owner: string;
	readonly hasOutcomes: boolean;
} & (
	| {
			readonly kind: "line";
			readonly lineUid: string;
			readonly selfItemUids?: readonly string[];
			readonly artworkUid?: string;
			readonly executionUid?: string;
			readonly consumer?: "production" | "interval" | "lifetime" | "reaction" | "merge";
			readonly mergeUid?: string;
			readonly mergeBranch?: "dragged" | "target";
			readonly reactionTitle?: string;
			readonly reactionConditionUid?: string;
			readonly runtimeSeconds?: number;
			readonly default?: boolean;
			readonly trigger?: LineTriggerEnumSchema.Type | "space-lifetime";
			readonly terminationCause?: LineUseCauseSchema.Type;
			readonly weight?: number;
			readonly showConditionUid?: string;
			readonly hideConditionUid?: string;
			readonly enableConditionUid: string;
			readonly disableConditionUid: string;
	  }
	| {
			readonly kind: "merge";
			readonly on: MergeSchema.Type["on"];
			readonly first: MergeSchema.Type["first"];
			readonly draggedLineCount: number;
			readonly targetLineCount: number;
			readonly ownership: "source" | "receiver";
			readonly target?: string;
			readonly targetGroup?: string;
	  }
	| {
			readonly kind: "lifetime";
			readonly durationSeconds: number;
	  }
	| {
			readonly kind: "interval";
			readonly intervalSeconds: number;
	  }
);

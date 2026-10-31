import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import type { LineTriggerEnumSchema } from "~/line-execution/schema/LineTriggerEnumSchema";
import type { TerminationCauseSchema } from "~/item-terminal/schema/TerminationCauseSchema";

export type GraphDiscoveryOperation = {
	readonly id: string;
	readonly title: string;
	readonly owner: string;
	readonly hasOutcomes: boolean;
} & (
	| {
			readonly kind: "line";
			readonly lineUid: string;
			readonly executionUid?: string;
			readonly consumer?: "production" | "interval" | "lifetime" | "units";
			readonly runtimeSeconds?: number;
			readonly default?: boolean;
			readonly trigger?: LineTriggerEnumSchema.Type;
			readonly terminationCause?: TerminationCauseSchema.Type;
			readonly weight: number;
			readonly showConditionUid?: string;
			readonly hideConditionUid?: string;
			readonly enableConditionUid: string;
			readonly disableConditionUid: string;
	  }
	| {
			readonly kind: "merge";
			readonly action: MergeSchema.Type["action"];
			readonly effect: MergeSchema.Type["effect"];
			readonly ownership: "source" | "receiver";
			readonly target?: string;
			readonly replacement?: string;
			readonly stackForm?: string;
			readonly destination?: string;
	  }
	| {
			readonly kind: "lifetime";
			readonly durationSeconds: number;
	  }
	| {
			readonly kind: "interval";
			readonly intervalSeconds: number;
	  }
	| {
			readonly kind: "depletion";
			readonly amount: number;
	  }
);

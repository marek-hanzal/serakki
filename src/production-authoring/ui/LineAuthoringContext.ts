import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { createContext, type ReactNode } from "react";
import type { FormSelection } from "~/item-authoring/type/FormSelection";
import type { FormValues } from "~/item-authoring/type/FormValues";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";

export namespace LineAuthoringContext {
	export interface Value {
		readonly lineUid?: string;
		readonly ownerIsSelf?: boolean;
		readonly allowsLockOutcome?: boolean;
		readonly interaction?: {
			readonly rule: Pick<InteractionSchema.Type, "on" | "selector">;
			readonly branch: InteractionSchema.Participant;
		};
		readonly definitions: Pick<ItemSchema.Type, "uid" | "conditions">;
		readonly selfItem?: FormValues;
		readonly renderCounterPickerFn?: (
			counterUid: string,
			onSelectFn: (uid: string) => void,
		) => ReactNode;
		readonly onConditionChangeFn?: (condition: ConditionSchema.Type) => void;
		readonly onConditionClearFn?: (uid: string) => void;
		/** A Rule can be edited in more than one panel over the same Item draft. */
		readonly conditionRuleKeys?: WeakMap<RuleSchema.Type, object>;
		readonly values: object;
		readonly validationIssues: readonly StudioFormValidationIssue[];
		readonly submissionAttempts: number;
		readonly selection: FormSelection;
	}
}

/** Shared controls read one owning draft; a Space deliberately supplies no Self Item. */
export const LineAuthoringContext = createContext<LineAuthoringContext.Value | undefined>(
	undefined,
);

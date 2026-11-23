import type { z } from "zod";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { createContext } from "react";
import type { FormSelection } from "~studio/item-authoring/type/FormSelection";
import type { FormValues } from "~studio/item-authoring/type/FormValues";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import type { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { InteractionParticipant } from "~studio/item-apply-receive/type/InteractionParticipant";

export namespace LineAuthoringContext {
	export interface Value {
		readonly lineUid?: number;
		readonly ownerIsSelf?: boolean;
		readonly interaction?: {
			readonly rule: Pick<InteractionSchema.Type, "on" | "selector">;
			readonly branch: InteractionParticipant;
		};
		readonly definitions: Pick<ItemSchema.Type, "uid" | "conditions">;
		readonly selfItem?: FormValues;
		readonly onConditionChangeFn?: (condition: z.infer<typeof ConditionSchema>) => void;
		readonly onConditionClearFn?: (uid: number) => void;
		/** A Rule can be edited in more than one panel over the same Item draft. */
		readonly conditionRuleKeys?: WeakMap<RuleSchema.Type, object>;
		readonly values: object;
		readonly validationIssues: readonly StudioFormValidationIssue[];
		/** Focus requests follow only this, never the live `validationIssues`. */
		readonly submission: useStudioCatalogEntryDraft.Submission;
		readonly selection: FormSelection;
	}
}

/** Shared controls read one owning draft. */
export const LineAuthoringContext = createContext<LineAuthoringContext.Value | undefined>(
	undefined,
);

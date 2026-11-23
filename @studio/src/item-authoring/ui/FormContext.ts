import type { z } from "zod";
import { createContext } from "react";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { useFormController } from "~studio/item-authoring/ui/useFormController";
import type { FormSelection } from "~studio/item-authoring/type/FormSelection";

export namespace FormContext {
	export interface Session extends useFormController.Output {
		readonly selection: FormSelection;
		/** Writes one Condition into the Item's registry, appending it when its UID is new. */
		readonly onConditionChangeFn: (condition: z.infer<typeof ConditionSchema>) => void;
		/** Drops a Condition only while it is unsaved and no longer referenced by the draft. */
		readonly onConditionClearFn: (uid: number) => void;
		/** A Rule can be edited in more than one panel over the same Item draft. */
		readonly conditionRuleKeys: WeakMap<RuleSchema.Type, object>;
	}
}

export const FormContext = createContext<FormContext.Session | undefined>(undefined);

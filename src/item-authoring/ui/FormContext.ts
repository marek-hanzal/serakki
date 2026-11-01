import { createContext } from "react";
import type { useFormController } from "~/item-authoring/ui/useFormController";

export namespace FormContext {
	export type Session = useFormController.Output & {
		readonly isNew: boolean;
		readonly create?: boolean;
		readonly inputIndex?: number;
		readonly ruleIndex?: number;
		readonly whenIndex?: number;
		readonly mergeIndex?: number;
		readonly outcomeSetIndex?: number;
		readonly outcomeRollIndex?: number;
		readonly outcomeIndex?: number;
		readonly lineUid?: string;
		readonly ruleSetUid?: string;
		readonly conditionUid?: string;
		readonly counterUid?: string;
		readonly reactionUid?: string;
		readonly influenceUid?: string;
		readonly productionUid?: string;
	};
}

export const FormContext = createContext<FormContext.Session | undefined>(undefined);

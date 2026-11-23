import { createContext } from "react";
import type { useFormController } from "~studio/item-authoring/ui/useFormController";
import type { FormSelection } from "~studio/item-authoring/type/FormSelection";

export namespace FormContext {
	export interface Session extends useFormController.Output {
		readonly selection: FormSelection;
	}
}

export const FormContext = createContext<FormContext.Session | undefined>(undefined);

import { createContext } from "react";
import type { useFormController } from "~/item-authoring/ui/useFormController";
import type { FormSelection } from "~/item-authoring/type/FormSelection";

export namespace FormContext {
	export type Session = useFormController.Output &
		FormSelection & {
			readonly isNew: boolean;
			readonly create?: boolean;
		};
}

export const FormContext = createContext<FormContext.Session | undefined>(undefined);

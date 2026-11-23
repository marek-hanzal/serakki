import { createContext } from "react";
import type { FormSelection } from "~studio/item-authoring/type/FormSelection";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { InteractionParticipant } from "~studio/item-apply-receive/type/InteractionParticipant";

export namespace LineAuthoringContext {
	export interface Value {
		/** Interval actions run on the Item itself, so its Inventory owner is fixed. */
		readonly ownerIsSelf?: boolean;
		readonly interaction?: {
			readonly rule: Pick<InteractionSchema.Type, "on" | "selector">;
			readonly branch: InteractionParticipant;
		};
		/** The form selection narrowed to this subtree; other subtrees open nothing. */
		readonly selection: FormSelection;
	}
}

/** Per-subtree scope of nested Outcome controls; the Item draft itself is the form session. */
export const LineAuthoringContext = createContext<LineAuthoringContext.Value | undefined>(
	undefined,
);

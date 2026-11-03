import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
export const InteractionDraftDefault = {
	uid: "",
	on: "apply",
	selector: {
		type: "item",
		itemUid: "",
	},
} satisfies InteractionSchema.Type;

import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
export const InteractionDraftDefault = {
	uid: "",
	on: "apply",
	first: "dragged",
	selector: {
		type: "item",
		itemUid: "",
	},
} satisfies InteractionSchema.Type;

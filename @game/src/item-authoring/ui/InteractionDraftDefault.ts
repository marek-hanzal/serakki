import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
export const InteractionDraftDefault = {
	uid: 0,
	on: "apply",
	selector: {
		type: "item",
		itemUid: 0,
	},
} satisfies InteractionSchema.Type;

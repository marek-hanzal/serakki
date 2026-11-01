import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
export const MergeDraftDefault = {
	uid: "",
	on: "dragged",
	first: "dragged",
	target: {
		type: "item",
		itemUid: "",
	},
} satisfies MergeSchema.Type;

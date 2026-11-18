import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

interface CreateDraftFnProps {
	readonly materialUid?: ItemSchema.Type["artwork"]["materialUid"];
	readonly uid: number;
}

/** Seeds shared Item defaults with the Material chosen by the creation entry point. */
export const createDraftFn = ({ materialUid = 0, uid }: CreateDraftFnProps): ItemSchema.Type => ({
	conditions: [],
	uid,
	title: "",
	ui: "detail",
	trigger: "open",
	artwork: {
		scale: 1,
		materialUid,
	},
});

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

interface CreateDraftFnProps {
	readonly materialUid?: ItemSchema.Type["artwork"]["materialUid"];
	readonly uid: string;
}

/** Seeds shared Item defaults with the Material chosen by the creation entry point. */
export const createDraftFn = ({ materialUid = "", uid }: CreateDraftFnProps): ItemSchema.Type => ({
	conditions: [],
	uid,
	title: "",
	ui: "simple-production",
	trigger: "open",
	progress: "default",
	artwork: {
		scale: 1,
		materialUid,
	},
});

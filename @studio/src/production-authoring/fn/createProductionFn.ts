import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";

/** Creates one Production recipe with a permanent identity. */
export const createProductionFn = (uid: number): ProductionDraft.Production => ({
	uid,
	title: "",
	description: "",
	input: [],
	outcome: {
		type: "sequence",
		outcome: [],
	},
	runtimeMs: 0,
	ui: "default",
});

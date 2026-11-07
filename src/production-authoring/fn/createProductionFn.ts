import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

export namespace createProductionFn {
	export type Start = "outcomes" | "line";
}

/** Both authoring choices create the same Production record with a permanent identity. */
export const createProductionFn = (
	uid: string,
	start: createProductionFn.Start,
): ProductionDraft.Production => ({
	uid,
	title: "",
	description: "",
	input: [],
	...(start === "outcomes"
		? {
				runtimeMs: 0,
				outcome: {
					type: "sequence",
					outcome: [],
				},
			}
		: {
				runtimeMs: 30_000,
			}),
	ui: "default",
});

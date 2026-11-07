import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { createLineFn } from "~/production-authoring/fn/createLineFn";

export namespace createProductionFn {
	export type Start = "outcomes" | "line";
}

/** Both authoring choices create the same Production record with a permanent identity. */
export const createProductionFn = (
	uid: string,
	start: createProductionFn.Start,
): ProductionDraft.Production => ({
	...createLineFn("", "", uid),
	...(start === "outcomes"
		? {
				runtimeMs: {
					base: 0,
				},
				outcome: {
					type: "sequence",
					outcome: [],
				},
			}
		: {
				runtimeMs: {
					base: 30_000,
				},
			}),
	ui: "default",
});

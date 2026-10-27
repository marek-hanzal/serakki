import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { LineSchema } from "~/production-line/schema/LineSchema";

/** Creates a Studio line draft with a caller-supplied immutable UID. */
export const createLineFn = (
	lines: ReadonlyArray<ProductionDraft.Line>,
	title: string,
	description: string,
	uid: string,
): LineSchema.Type => {
	return {
		uid,
		title,
		ui: "default",
		description,
		trigger: "manual",
		default: lines.length === 0,
		weight: 1,
		show: true,
		enable: true,
		runtimeMs: 30_000,
		input: [],
		rules: [],
	};
};

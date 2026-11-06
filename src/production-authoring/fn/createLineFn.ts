import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

/** Creates a Studio line draft with a caller-supplied immutable UID. */
export const createLineFn = (
	title: string,
	description: string,
	uid: string,
): ProductionDraft.Line => {
	return {
		uid,
		title,
		description,
		input: [],
	};
};

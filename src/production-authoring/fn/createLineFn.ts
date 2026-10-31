import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readConstantConditionUidFn } from "~/condition/fn/readConstantConditionUidFn";

/** Creates a Studio line draft with a caller-supplied immutable UID. */
export const createLineFn = (
	title: string,
	description: string,
	uid: string,
	catalog: Pick<ItemSchema.Type, "conditions" | "ruleSets">,
): ProductionDraft.Line => {
	const always = readConstantConditionUidFn(true, catalog) ?? "";
	const never = readConstantConditionUidFn(false, catalog) ?? "";
	return {
		uid,
		title,
		description,
		enable: always,
		disable: never,
		input: [],
	};
};

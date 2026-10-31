import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readConstantConditionUidFn } from "~/condition/fn/readConstantConditionUidFn";

/** Creates a Studio line draft with a caller-supplied immutable UID. */
export const createLineFn = (
	title: string,
	description: string,
	uid: string,
	catalog: Pick<GameConfig, "conditions" | "ruleSets">,
): ProductionDraft.Line => {
	const always = readConstantConditionUidFn(true, catalog) ?? "";
	const never = readConstantConditionUidFn(false, catalog) ?? "";
	return {
		uid,
		title,
		description,
		weight: 1,
		enable: always,
		disable: never,
		input: [],
	};
};

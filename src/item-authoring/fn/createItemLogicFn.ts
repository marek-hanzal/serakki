import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Seeds explicit local authoring definitions; runtime never supplies missing gates. */
export const createItemLogicFn = (): Pick<
	ItemSchema.Type,
	"ruleSets" | "conditions" | "influences"
> => ({
	ruleSets: [
		true,
		false,
	].map((value) => ({
		uid: value ? "ruleset:always" : "ruleset:never",
		title: value ? "Always" : "Never",
		rules: [
			{
				type: "constant",
				value,
				not: false,
			},
		],
	})),
	conditions: [
		true,
		false,
	].map((value) => ({
		uid: value ? "condition:always" : "condition:never",
		title: value ? "Always" : "Never",
		ruleSets: [
			{
				ruleSetUid: value ? "ruleset:always" : "ruleset:never",
				not: false,
			},
		],
	})),
	influences: [],
});

import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";

/** Seeds explicit local authoring definitions; runtime never supplies missing gates. */
export const createConstantConditionDefinitionsFn = () =>
	({
		conditions: [
			true,
			false,
		].map((value) => ({
			uid: value ? "condition:always" : "condition:never",
			title: value ? "Always" : "Never",
			ruleSets: [
				{
					uid: value ? "ruleset:always" : "ruleset:never",
					title: value ? "Always" : "Never",
					not: false,
					rules: [
						{
							type: "constant",
							value,
							not: false,
						},
					],
				},
			],
		})),
	}) satisfies Pick<ConditionDefinitions, "conditions">;

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { OutcomeConditionsSchema } from "~/outcome/schema/OutcomeConditionsSchema";
import type { ProductionSchema } from "~/production/schema/ProductionSchema";

/** Explicit authored facts for synthetic games; the production schema has no gate defaults. */
export const constantConditions = {
	ruleSets: [
		{
			uid: "ruleset:always",
			title: "Always",
			rules: [
				{
					type: "constant",
					value: true,
					not: false,
				},
			],
		},
		{
			uid: "ruleset:never",
			title: "Never",
			rules: [
				{
					type: "constant",
					value: false,
					not: false,
				},
			],
		},
	],
	conditions: [
		{
			uid: "condition:always",
			title: "Always",
			ruleSets: [
				{
					ruleSetUid: "ruleset:always",
					not: false,
				},
			],
		},
		{
			uid: "condition:never",
			title: "Never",
			ruleSets: [
				{
					ruleSetUid: "ruleset:never",
					not: false,
				},
			],
		},
	],
	influences: [],
} satisfies Pick<ItemSchema.Type, "ruleSets" | "conditions" | "influences">;

export const constantLineConditions = {
	enable: "condition:always",
	disable: "condition:never",
} satisfies Pick<LineSchema.Type, "enable" | "disable">;

export const constantProductionConditions = {
	show: "condition:always",
	hide: "condition:never",
} satisfies Pick<ProductionSchema.Type, "show" | "hide">;

export const constantOutcomeConditions = {
	enable: "condition:always",
	disable: "condition:never",
} satisfies OutcomeConditionsSchema.Type;

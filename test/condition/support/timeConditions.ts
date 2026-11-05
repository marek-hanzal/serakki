import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Ordinary pinned world-time facts for synthetic runtimes explicitly starting around noon. */
export const timeConditions = {
	conditions: [
		{
			uid: "condition:daytime",
			title: "Daytime",
			ruleSets: [
				{
					uid: "ruleset:daytime",
					title: "Daytime",
					rules: [
						{
							type: "time",
							min: 600,
							max: 900,
							not: false,
						},
					],
					not: false,
				},
			],
		},
		{
			uid: "condition:nighttime",
			title: "Nighttime",
			ruleSets: [
				{
					uid: "ruleset:nighttime",
					title: "Nighttime",
					rules: [
						{
							type: "time",
							min: 600,
							max: 900,
							not: true,
						},
					],
					not: false,
				},
			],
		},
	],
} satisfies Pick<ItemSchema.Type, "conditions">;

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Ordinary pinned world-time facts for synthetic runtimes explicitly starting around noon. */
export const timeConditions = {
	conditions: [
		{
			uid: "condition:daytime",
			title: "Daytime",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: "ruleset:daytime",
				title: "Daytime",
				children: [
					{
						type: "time",
						min: 600,
						max: 900,
						not: false,
					},
				],
				not: false,
			},
		},
		{
			uid: "condition:nighttime",
			title: "Nighttime",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: "ruleset:nighttime",
				title: "Nighttime",
				children: [
					{
						type: "time",
						min: 600,
						max: 900,
						not: true,
					},
				],
				not: false,
			},
		},
	],
} satisfies Pick<ItemSchema.Type, "conditions">;

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Ordinary pinned world-time facts for synthetic runtimes explicitly starting around noon. */
export const timeConditions = (uids: {
	readonly daytime: number;
	readonly daytimeRuleSet: number;
	readonly nighttime: number;
	readonly nighttimeRuleSet: number;
}) =>
	({
		conditions: [
			{
				uid: uids.daytime,
				title: "Daytime",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: uids.daytimeRuleSet,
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
				uid: uids.nighttime,
				title: "Nighttime",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: uids.nighttimeRuleSet,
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
	}) satisfies Pick<ItemSchema.Type, "conditions">;

import type { z } from "zod";
import { configFn, order, OrderTestUids as U } from "../OrderOutcome.test/fixture";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

export const replacement = {
	type: "replace",
	itemUid: U.forge,
} as const;
export const selfOrder = {
	...order,
	target: {
		type: "self",
	},
} as const;
export const ReplaceTestUids = {
	replace: 9101,
	accepted: 9102,
	isolated: 9103,
	fresh: 207,
} as const;
export const config = configFn({
	material: true,
});
export const laterSelfOutcomes = [
	{
		type: "move",
	},
	{
		type: "counter",
		counterUid: U.coins,
		delta: 3,
	},
	selfOrder,
	{
		type: "space",
		space: {
			type: "inventory",
			spaceUid: U.home,
		},
	},
	{
		type: "item",
		subject: "self",
		placement: "drop",
	},
	{
		type: "item",
		subject: "item",
		itemUid: U.tool,
		quantity: {
			min: 1,
			max: 1,
		},
		placement: "drop",
		destination: {
			type: "inventory",
			owner: "self",
			spaceUid: U.home,
		},
	},
	{
		type: "remove",
	},
	{
		...replacement,
		itemUid: U.tool,
	},
] satisfies readonly z.infer<typeof OutcomeSchema>[];

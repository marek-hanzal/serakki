import { configFn, order, OrderTestUids as O } from "../OrderOutcome.test/fixture";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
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
export const config = configFn(true);
export const laterSelfOutcomes = [
	{
		type: "move",
	},
	{
		type: "counter",
		counterUid: O.coins,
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
] satisfies readonly OutcomeSchema.Type[];
